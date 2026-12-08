import { useEffect, useState } from 'react'
import { canManageOrganization as canManageOrganizationRole } from '../app/organizationAccess'
import { supabase } from '../lib/supabaseClient'

const ORGANIZATION_LOGO_BUCKET = 'karang-taruna-organization-assets'
const MAX_LOGO_SIZE = 2 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const ORGANIZATION_PAGES = ['organisasi', 'kepanitiaan']

export function useOrganizationController({ page, role, userId }) {
  const [profile, setProfile] = useState(null)
  const [officers, setOfficers] = useState([])
  const [activities, setActivities] = useState([])
  const [committeeAssignments, setCommitteeAssignments] = useState([])
  const [loadedPage, setLoadedPage] = useState('dashboard')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const canManageOrganization = canManageOrganizationRole(role)
  const isOrganizationPage = ORGANIZATION_PAGES.includes(page)
  const isLoading = isOrganizationPage && loadedPage !== page

  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(''), 2500)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!userId || !role || !ORGANIZATION_PAGES.includes(page)) return undefined

    let cancelled = false

    Promise.all([
      supabase.from('organization_profiles').select('*').eq('id', 1).maybeSingle(),
      supabase.from('organization_officers').select('*').order('starts_on', { ascending: false }),
      supabase.from('organization_activities').select('*').order('activity_date', { ascending: false }),
      supabase
        .from('organization_committee_assignments')
        .select('*')
        .order('created_at', { ascending: false }),
    ])
      .then(([profileResult, officersResult, activitiesResult, assignmentsResult]) => {
        if (cancelled) return

        const queryError = [
          profileResult.error,
          officersResult.error,
          activitiesResult.error,
          assignmentsResult.error,
        ].find(Boolean)

        if (queryError) {
          console.error('Gagal memuat data organisasi:', queryError)
          setError(
            `Gagal memuat data organisasi: ${queryError.message}. Pastikan migration profil organisasi sudah diterapkan pada environment Supabase yang digunakan aplikasi.`
          )
          return
        }

        setError('')
        setProfile(profileResult.data)
        setOfficers(officersResult.data || [])
        setActivities(activitiesResult.data || [])
        setCommitteeAssignments(assignmentsResult.data || [])
      })
      .catch((loadError) => {
        if (cancelled) return
        console.error('Gagal memuat data organisasi:', loadError)
        setError('Gagal memuat data organisasi dari Supabase.')
      })
      .finally(() => {
        if (!cancelled) {
          setLoadedPage(page)
        }
      })

    return () => {
      cancelled = true
    }
  }, [page, role, userId])

  function rejectWithoutPermission() {
    setError('Akun ini tidak memiliki izin mengelola data organisasi.')
    return false
  }

  async function saveProfile(values, logoFile) {
    if (!canManageOrganization) return rejectWithoutPermission()
    const organizationName = values.organization_name?.trim()
    if (!organizationName) {
      setError('Nama organisasi wajib diisi.')
      return false
    }
    if (logoFile && !['image/jpeg', 'image/png', 'image/webp'].includes(logoFile.type)) {
      setError('Logo harus berupa file JPG, PNG, atau WebP.')
      return false
    }
    if (logoFile && logoFile.size > MAX_LOGO_SIZE) {
      setError('Ukuran logo maksimal 2 MB.')
      return false
    }

    setSaving(true)
    setError('')
    let uploadedPath = null

    if (logoFile) {
      const safeName = logoFile.name.replace(/[^a-zA-Z0-9._-]/g, '-')
      uploadedPath = `profile/${crypto.randomUUID()}-${safeName}`
      const { error: uploadError } = await supabase.storage
        .from(ORGANIZATION_LOGO_BUCKET)
        .upload(uploadedPath, logoFile, {
          cacheControl: '3600',
          contentType: logoFile.type,
          upsert: false,
        })

      if (uploadError) {
        console.error('Gagal mengupload logo organisasi:', uploadError)
        setSaving(false)
        setError(`Gagal mengupload logo: ${uploadError.message}`)
        return false
      }
    }

    const previousLogoPath = profile?.logo_path || null
    const nextProfile = {
      id: 1,
      organization_name: organizationName,
      area: values.area?.trim() || null,
      founded_year: values.founded_year ? Number(values.founded_year) : null,
      active_period: values.active_period?.trim() || null,
      vision: values.vision?.trim() || null,
      mission: values.mission?.trim() || null,
      contact: values.contact?.trim() || null,
      additional_info: values.additional_info?.trim() || null,
      logo_path: uploadedPath || previousLogoPath,
      updated_by: userId,
    }

    const { data, error: saveError } = await supabase
      .from('organization_profiles')
      .upsert(nextProfile, { onConflict: 'id' })
      .select()
      .single()

    if (saveError) {
      console.error('Gagal menyimpan profil organisasi:', saveError)
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage
          .from(ORGANIZATION_LOGO_BUCKET)
          .remove([uploadedPath])
        if (cleanupError) {
          console.error('Gagal membersihkan logo yang tidak tersimpan:', cleanupError)
        }
      }
      setSaving(false)
      setError(`Gagal menyimpan profil organisasi: ${saveError.message}`)
      return false
    }

    setProfile(data)
    if (uploadedPath && previousLogoPath) {
      const { error: removeError } = await supabase.storage
        .from(ORGANIZATION_LOGO_BUCKET)
        .remove([previousLogoPath])
      if (removeError) {
        console.error('Profil tersimpan, tetapi logo lama gagal dihapus:', removeError)
        setError('Profil tersimpan, tetapi file logo lama gagal dihapus.')
      }
    }
    setSaving(false)
    setToast('Profil organisasi disimpan')
    return true
  }

  async function saveOfficer(values, id) {
    if (!canManageOrganization) return rejectWithoutPermission()
    if (!values.person_name?.trim() || !values.position_title?.trim() || !values.term?.trim() || !values.starts_on) {
      setError('Nama, jabatan, periode, dan tanggal mulai wajib diisi.')
      return false
    }

    const record = {
      member_id: values.member_id || null,
      person_name: values.person_name.trim(),
      position_title: values.position_title.trim(),
      division: values.division?.trim() || null,
      term: values.term.trim(),
      starts_on: values.starts_on,
      ends_on: values.ends_on || null,
      notes: values.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    }
    setSaving(true)
    setError('')

    const query = id
      ? supabase.from('organization_officers').update(record).eq('id', id)
      : supabase.from('organization_officers').insert({ ...record, created_by: userId })
    const { data, error: saveError } = await query.select().single()

    setSaving(false)
    if (saveError) {
      console.error('Gagal menyimpan pengurus:', saveError)
      setError(`Gagal menyimpan data pengurus: ${saveError.message}`)
      return false
    }

    setOfficers((current) => id
      ? current.map((officer) => officer.id === id ? data : officer)
      : [data, ...current])
    setToast(id ? 'Data pengurus diperbarui' : 'Pengurus ditambahkan')
    return true
  }

  async function endOfficerTerm(id, endsOn) {
    if (!canManageOrganization) return rejectWithoutPermission()
    if (!endsOn) {
      setError('Tentukan tanggal akhir masa jabatan.')
      return false
    }
    const officer = officers.find((item) => item.id === id)
    if (officer && endsOn < officer.starts_on) {
      setError('Tanggal akhir tidak boleh sebelum tanggal mulai.')
      return false
    }

    setSaving(true)
    setError('')
    const { data, error: saveError } = await supabase
      .from('organization_officers')
      .update({ ends_on: endsOn, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    setSaving(false)

    if (saveError) {
      console.error('Gagal mengakhiri masa jabatan:', saveError)
      setError(`Gagal mengakhiri masa jabatan: ${saveError.message}`)
      return false
    }

    setOfficers((current) => current.map((item) => item.id === id ? data : item))
    setToast('Masa jabatan diakhiri; riwayat tetap tersimpan')
    return true
  }

  async function saveMemberAvatar(memberId, file, previousPath = null) {
    if (role !== 'bendahara') {
      setError('Hanya bendahara yang dapat mengubah foto anggota.')
      return null
    }

    if (!Number.isInteger(Number(memberId)) || Number(memberId) <= 0) {
      setError('Pilih anggota dari daftar anggota yang sudah ada.')
      return null
    }
    if (file && !ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError('Foto harus berupa file JPG, PNG, atau WebP.')
      return null
    }
    if (file && file.size > MAX_LOGO_SIZE) {
      setError('Ukuran foto maksimal 2 MB.')
      return null
    }

    let uploadedPath = null

    setSaving(true)
    setError('')

    if (file) {
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1]
      uploadedPath = `profile/members/${memberId}/${crypto.randomUUID()}.${extension}`
      const { error: uploadError } = await supabase.storage
        .from(ORGANIZATION_LOGO_BUCKET)
        .upload(uploadedPath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false,
        })

      if (uploadError) {
        console.error('Gagal mengupload foto anggota:', uploadError)
        setSaving(false)
        setError(`Gagal mengupload foto: ${uploadError.message}`)
        return null
      }
    }

    const { data, error: saveError } = await supabase
      .from('members')
      .update({ avatar_path: uploadedPath })
      .eq('id', memberId)
      .select('id, avatar_path')
      .single()

    if (saveError) {
      console.error('Gagal menyimpan foto anggota:', saveError)
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage
          .from(ORGANIZATION_LOGO_BUCKET)
          .remove([uploadedPath])
        if (cleanupError) {
          console.error('Gagal membersihkan foto anggota yang tidak tersimpan:', cleanupError)
        }
      }
      setSaving(false)
      setError(`Gagal menyimpan foto anggota: ${saveError.message}`)
      return null
    }

    if (previousPath) {
      const { error: removeError } = await supabase.storage
        .from(ORGANIZATION_LOGO_BUCKET)
        .remove([previousPath])
      if (removeError) {
        console.error('Foto anggota diperbarui, tetapi foto lama gagal dihapus:', removeError)
        setError('Foto tersimpan, tetapi file foto lama gagal dihapus.')
      }
    }

    setSaving(false)
    setToast(file ? 'Foto anggota disimpan' : 'Foto anggota dihapus')
    return data
  }

  async function saveActivity(values, id) {
    if (!canManageOrganization) return rejectWithoutPermission()
    if (!values.title?.trim()) {
      setError('Nama kegiatan wajib diisi.')
      return false
    }

    const record = {
      title: values.title.trim(),
      activity_date: values.activity_date || null,
      location: values.location?.trim() || null,
      description: values.description?.trim() || null,
      updated_at: new Date().toISOString(),
    }
    setSaving(true)
    setError('')

    const query = id
      ? supabase.from('organization_activities').update(record).eq('id', id)
      : supabase.from('organization_activities').insert({ ...record, created_by: userId })
    const { data, error: saveError } = await query.select().single()
    setSaving(false)

    if (saveError) {
      console.error('Gagal menyimpan kegiatan:', saveError)
      setError(`Gagal menyimpan kegiatan: ${saveError.message}`)
      return false
    }

    setActivities((current) => id
      ? current.map((activity) => activity.id === id ? data : activity)
      : [data, ...current])
    setToast(id ? 'Kegiatan diperbarui' : 'Kegiatan ditambahkan')
    return data
  }

  async function archiveActivity(id) {
    if (!canManageOrganization) return rejectWithoutPermission()
    setSaving(true)
    setError('')
    const { data, error: saveError } = await supabase
      .from('organization_activities')
      .update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    setSaving(false)

    if (saveError) {
      console.error('Gagal mengarsipkan kegiatan:', saveError)
      setError(`Gagal mengarsipkan kegiatan: ${saveError.message}`)
      return false
    }

    setActivities((current) => current.map((activity) => activity.id === id ? data : activity))
    setToast('Kegiatan diarsipkan; susunan panitia tetap tersimpan')
    return true
  }

  async function saveCommitteeAssignment(values, id) {
    if (!canManageOrganization) return rejectWithoutPermission()
    if (!values.activity_id || !values.person_name?.trim() || !values.position?.trim()) {
      setError('Kegiatan, nama anggota panitia, dan jabatan wajib diisi.')
      return false
    }

    const record = {
      activity_id: values.activity_id,
      member_id: values.member_id || null,
      person_name: values.person_name.trim(),
      position: values.position.trim(),
      division: values.division?.trim() || null,
      task: values.task?.trim() || null,
      updated_at: new Date().toISOString(),
    }
    setSaving(true)
    setError('')

    const query = id
      ? supabase.from('organization_committee_assignments').update(record).eq('id', id)
      : supabase.from('organization_committee_assignments').insert({ ...record, created_by: userId })
    const { data, error: saveError } = await query.select().single()
    setSaving(false)

    if (saveError) {
      console.error('Gagal menyimpan susunan panitia:', saveError)
      setError(`Gagal menyimpan susunan panitia: ${saveError.message}`)
      return false
    }

    setCommitteeAssignments((current) => id
      ? current.map((assignment) => assignment.id === id ? data : assignment)
      : [data, ...current])
    setToast(id ? 'Susunan panitia diperbarui' : 'Anggota panitia ditambahkan')
    return true
  }

  async function deleteCommitteeAssignment(id) {
    if (!canManageOrganization) return rejectWithoutPermission()
    setSaving(true)
    setError('')
    const { error: deleteError } = await supabase
      .from('organization_committee_assignments')
      .delete()
      .eq('id', id)
    setSaving(false)

    if (deleteError) {
      console.error('Gagal menghapus anggota panitia:', deleteError)
      setError(`Gagal menghapus anggota panitia: ${deleteError.message}`)
      return false
    }

    setCommitteeAssignments((current) => current.filter((assignment) => assignment.id !== id))
    setToast('Anggota panitia dihapus')
    return true
  }

  function getLogoUrl(path = profile?.logo_path) {
    if (!path) return ''
    return supabase.storage.from(ORGANIZATION_LOGO_BUCKET).getPublicUrl(path).data.publicUrl
  }

  function getMemberAvatarUrl(path) {
    if (!path) return ''
    return supabase.storage.from(ORGANIZATION_LOGO_BUCKET).getPublicUrl(path).data.publicUrl
  }

  return {
    profile,
    officers,
    activities,
    committeeAssignments,
    saving,
    error,
    setError,
    toast,
    canManageOrganization,
    loading: isLoading,
    getLogoUrl,
    getMemberAvatarUrl,
    saveProfile,
    saveMemberAvatar,
    saveOfficer,
    endOfficerTerm,
    saveActivity,
    archiveActivity,
    saveCommitteeAssignment,
    deleteCommitteeAssignment,
  }
}

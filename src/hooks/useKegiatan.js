import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

// Pesan dari trigger/RPC database sudah berbahasa Indonesia dan jelas
// ("Item RAB hanya bisa diubah saat RAB berstatus Draft", dst.), jadi
// langsung ditampilkan apa adanya.
const messageOf = (error, fallback) => error?.message || fallback

export const toKegiatan = (row) => ({
  id: row.id,
  name: row.name,
  startDate: row.start_date,
  endDate: row.end_date,
  organizationActivityId: row.organization_activity_id || null,
  location: row.location || '',
  description: row.description || '',
  status: row.status,
  rabNote: row.rab_note || '',
  submittedAt: row.submitted_at,
  approvedAt: row.approved_at,
  approvedByEmail: row.approved_by_email,
  finishedAt: row.finished_at,
  voided: Boolean(row.voided_at),
  voidReason: row.void_reason || '',
})

export const toRabItem = (row) => ({
  id: row.id,
  kegiatanId: row.kegiatan_id,
  category: row.category,
  description: row.description,
  amount: Number(row.amount_planned) || 0,
})

export const toPanitia = (row) => ({
  id: row.id,
  kegiatanId: row.kegiatan_id,
  jabatan: row.jabatan,
  memberId: row.member_id,
  namaManual: row.nama_manual || '',
  sortOrder: row.sort_order || 0,
})

export function useKegiatan({ userId, role }) {
  const [kegiatan, setKegiatan] = useState([])
  const [rabItems, setRabItems] = useState([])
  const [panitia, setPanitia] = useState([])
  const [organizationCommitteeAssignments, setOrganizationCommitteeAssignments] = useState([])
  const [officers, setOfficers] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!userId || !role) return undefined

    let active = true

    async function load() {
      setLoading(true)
      const [kg, rab, pan, off, committee] = await Promise.all([
        supabase.from('kegiatan').select('*').order('id', { ascending: false }),
        supabase.from('rab_items').select('*').order('id', { ascending: true }),
        supabase.from('kepanitiaan').select('*').order('sort_order').order('id'),
        // Struktur inti (opsional): kalau tabelnya belum ada, abaikan saja.
        supabase.from('organization_officers').select('*').is('ends_on', null).order('starts_on'),
        supabase
          .from('organization_committee_assignments')
          .select('id, activity_id, member_id, person_name, position, division')
          .order('position')
          .order('division'),
      ])

      if (!active) return

      if (kg.error || rab.error || pan.error || committee.error) {
        console.error('Gagal memuat kegiatan:', kg.error || rab.error || pan.error || committee.error)
        setLoadError('Data kegiatan belum bisa dimuat. Pastikan migration RAB sudah dijalankan di Supabase.')
      } else {
        setLoadError('')
        setKegiatan(kg.data.map(toKegiatan))
        setRabItems(rab.data.map(toRabItem))
        setPanitia(pan.data.map(toPanitia))
        setOrganizationCommitteeAssignments(committee.data || [])
      }
      setOfficers(off.error ? [] : off.data)
      setLoading(false)
    }

    load()
    return () => {
      active = false
    }
  }, [userId, role])

  const replaceKegiatan = useCallback((row) => {
    const next = toKegiatan(row)
    setKegiatan((list) => (list.some((k) => k.id === next.id)
      ? list.map((k) => (k.id === next.id ? next : k))
      : [next, ...list]))
    return next
  }, [])

  // Semua aksi mengembalikan { ok, error } supaya halaman yang menampilkan pesannya.
  async function run(task, fallback) {
    setBusy(true)
    try {
      return await task()
    } catch (err) {
      console.error(fallback, err)
      return { ok: false, error: fallback }
    } finally {
      setBusy(false)
    }
  }

  const addKegiatan = (form) => run(async () => {
    const name = form.name.trim()
    if (!name) return { ok: false, error: 'Isi nama kegiatan.' }
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      return { ok: false, error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' }
    }
    const { data, error } = await supabase
      .from('kegiatan')
      .insert([{
        name,
        start_date: form.startDate || null,
        end_date: form.endDate || null,
        location: form.location.trim() || null,
        description: form.description.trim() || null,
      }])
      .select()
      .single()
    if (error) return { ok: false, error: messageOf(error, 'Gagal menyimpan kegiatan.') }
    return { ok: true, kegiatan: replaceKegiatan(data) }
  }, 'Gagal menyimpan kegiatan.')

  const voidKegiatan = (id, reason) => run(async () => {
    if (reason.trim().length < 5) return { ok: false, error: 'Alasan pembatalan minimal 5 huruf.' }
    const { data, error } = await supabase
      .from('kegiatan')
      .update({ voided_at: new Date().toISOString(), void_reason: reason.trim() })
      .eq('id', id)
      .select()
      .single()
    if (error) return { ok: false, error: messageOf(error, 'Gagal membatalkan kegiatan.') }
    replaceKegiatan(data)
    return { ok: true }
  }, 'Gagal membatalkan kegiatan.')

  const addRabItem = (kegiatanId, form) => run(async () => {
    const amount = Number(form.amount)
    if (!form.category) return { ok: false, error: 'Pilih kategori.' }
    if (!form.description.trim()) return { ok: false, error: 'Isi keterangan item.' }
    if (!(amount > 0)) return { ok: false, error: 'Nominal harus lebih dari 0.' }
    const { data, error } = await supabase
      .from('rab_items')
      .insert([{
        kegiatan_id: kegiatanId,
        category: form.category,
        description: form.description.trim(),
        amount_planned: Math.round(amount),
      }])
      .select()
      .single()
    if (error) return { ok: false, error: messageOf(error, 'Gagal menambah item RAB.') }
    setRabItems((list) => [...list, toRabItem(data)])
    return { ok: true }
  }, 'Gagal menambah item RAB.')

  const removeRabItem = (id) => run(async () => {
    const { error } = await supabase.from('rab_items').delete().eq('id', id)
    if (error) return { ok: false, error: messageOf(error, 'Gagal menghapus item RAB.') }
    setRabItems((list) => list.filter((x) => x.id !== id))
    return { ok: true }
  }, 'Gagal menghapus item RAB.')

  const callStatusRpc = (name, args, fallback) => run(async () => {
    const { data, error } = await supabase.rpc(name, args)
    if (error) return { ok: false, error: messageOf(error, fallback) }
    replaceKegiatan(data)
    return { ok: true }
  }, fallback)

  const submitRab = (id) => callStatusRpc('submit_kegiatan_rab', { p_kegiatan_id: id }, 'Gagal mengajukan RAB.')
  const approveRab = (id) => callStatusRpc(
    'review_kegiatan_rab',
    { p_kegiatan_id: id, p_decision: 'approve', p_reason: null },
    'Gagal menyetujui RAB.'
  )
  const requestRevision = (id, reason) => callStatusRpc(
    'review_kegiatan_rab',
    { p_kegiatan_id: id, p_decision: 'revise', p_reason: reason },
    'Gagal meminta revisi.'
  )
  const finishKegiatan = (id) => callStatusRpc('finish_kegiatan', { p_kegiatan_id: id }, 'Gagal menandai selesai.')

  const addPanitiaRows = (kegiatanId, rows) => run(async () => {
    const payload = rows.map((r, index) => ({
      kegiatan_id: kegiatanId,
      jabatan: r.jabatan.trim(),
      member_id: r.memberId || null,
      nama_manual: r.memberId ? null : (r.namaManual || '').trim() || null,
      sort_order: r.sortOrder ?? index,
    }))
    if (payload.some((p) => !p.jabatan)) return { ok: false, error: 'Isi jabatan.' }
    if (payload.some((p) => !p.member_id && !p.nama_manual)) {
      return { ok: false, error: 'Pilih anggota atau isi nama manual.' }
    }
    const { data, error } = await supabase.from('kepanitiaan').insert(payload).select()
    if (error) return { ok: false, error: messageOf(error, 'Gagal menyimpan panitia.') }
    setPanitia((list) => [...list, ...data.map(toPanitia)])
    return { ok: true, count: data.length }
  }, 'Gagal menyimpan panitia.')

  const removePanitia = (id) => run(async () => {
    const { error } = await supabase.from('kepanitiaan').delete().eq('id', id)
    if (error) return { ok: false, error: messageOf(error, 'Gagal menghapus panitia.') }
    setPanitia((list) => list.filter((x) => x.id !== id))
    return { ok: true }
  }, 'Gagal menghapus panitia.')

  return {
    kegiatan,
    rabItems,
    panitia,
    organizationCommitteeAssignments,
    officers,
    loading,
    loadError,
    busy,
    addKegiatan,
    voidKegiatan,
    addRabItem,
    removeRabItem,
    submitRab,
    approveRab,
    requestRevision,
    finishKegiatan,
    addPanitiaRows,
    removePanitia,
  }
}

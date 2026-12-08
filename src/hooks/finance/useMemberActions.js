import { DEFAULT_TARGET } from '../../app/config'
import { supabase } from '../../lib/supabaseClient'

export function createMemberActions({
  canEdit,
  members,
  setMembers,
  newName,
  setNewName,
  newTarget,
  setNewTarget,
  setFormError,
  setToast,
  editName,
  setEditName,
  editTarget,
  setEditTarget,
  setEditingId,
  nyicilMember,
  setNyicilMember,
  danusanMember,
  setDanusanMember,
}) {
  async function addMember(event) {
    event.preventDefault()
    if (!canEdit) return setFormError('Akun ini tidak memiliki izin mengubah data anggota.')
    const name = newName.trim()
    const target = Number(newTarget)

    if (!name) return setFormError('Nama anggota tidak boleh kosong.')
    if (members.some((member) => member.name.toLowerCase() === name.toLowerCase())) {
      return setFormError('Nama anggota sudah ada.')
    }
    if (!(target > 0)) return setFormError('Target harus lebih dari 0.')

    const { data, error } = await supabase
      .from('members')
      .insert([{ name, target, active: true }])
      .select()
      .single()

    if (error) {
      console.error('Gagal menambah anggota:', error)
      return setFormError('Gagal menyimpan anggota ke database.')
    }

    setMembers((list) => [...list, data])
    setNewName('')
    setNewTarget(String(DEFAULT_TARGET))
    setFormError('')
    setToast('Anggota ditambahkan')
  }

  function startEdit(member) {
    if (!canEdit) return
    setEditingId(member.id)
    setEditName(member.name)
    setEditTarget(String(member.target))
    setFormError('')
  }

  async function saveEdit(id) {
    if (!canEdit) return setFormError('Akun ini tidak memiliki izin mengubah data anggota.')
    const name = editName.trim()
    const target = Number(editTarget)

    if (!name) return setFormError('Nama tidak boleh kosong.')
    if (members.some((member) => member.id !== id && member.name.toLowerCase() === name.toLowerCase())) {
      return setFormError('Nama anggota sudah ada.')
    }
    if (!(target > 0)) return setFormError('Target harus lebih dari 0.')

    const { data, error } = await supabase
      .from('members')
      .update({ name, target })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      console.error('Gagal mengubah anggota:', error)
      return setFormError('Gagal menyimpan perubahan ke database.')
    }

    setMembers((list) => list.map((member) => (member.id === id ? data : member)))
    setEditingId(null)
    setFormError('')
    setToast('Perubahan disimpan')
  }

  async function toggleActive(member) {
    if (!canEdit) return setFormError('Akun ini tidak memiliki izin mengubah data anggota.')
    const nextActive = member.active === false

    if (!nextActive) {
      const confirmed = window.confirm(
        `Nonaktifkan "${member.name}"? Riwayatnya tetap tersimpan, tapi ia tidak muncul di pilihan anggota dan tidak dihitung dalam target.`
      )
      if (!confirmed) return
    }

    const { data, error } = await supabase
      .from('members')
      .update({ active: nextActive })
      .eq('id', member.id)
      .select()
      .single()

    if (error) {
      console.error('Gagal mengubah status anggota:', error)
      setFormError('Gagal mengubah status anggota.')
      return
    }

    setMembers((list) => list.map((item) => (item.id === member.id ? data : item)))
    if (!nextActive) {
      if (nyicilMember === String(member.id)) setNyicilMember('')
      if (danusanMember === String(member.id)) setDanusanMember('')
    }
    setToast(nextActive ? 'Anggota diaktifkan' : 'Anggota dinonaktifkan')
  }

  return { addMember, startEdit, saveEdit, toggleActive }
}

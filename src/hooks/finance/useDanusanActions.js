import { MAX_PROOF_SIZE } from '../../app/config'
import { toDanusan } from '../../app/mappers'
import { supabase } from '../../lib/supabaseClient'

export function createDanusanActions({
  canEdit,
  danusanMember,
  setDanusanMember,
  danusanItems,
  setDanusanItems,
  danusanProof,
  setDanusanProof,
  danusanResult,
  setSaving,
  setFormError,
  setDanusanTransactions,
  uploadProof,
  removeProof,
  setToast,
}) {
  function updateItem(index, changes) {
    setDanusanItems((items) =>
      items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...changes } : item))
    )
  }

  async function saveDanusan(event) {
    event.preventDefault()
    if (!canEdit) return setFormError('Akun ini tidak memiliki izin mencatat transaksi.')
    if (!danusanMember) return setFormError('Pilih anggota dulu.')
    if (danusanResult.total === 0) return setFormError('Isi jumlah minimal satu produk.')
    if (!danusanProof) return setFormError('Upload bukti pembayaran dulu.')
    if (danusanProof.size > MAX_PROOF_SIZE) return setFormError('Ukuran file maksimal 2 MB.')

    setSaving(true)
    setFormError('')

    let filePath
    try {
      filePath = await uploadProof('danusan', danusanProof)
    } catch (uploadError) {
      console.error('Gagal upload bukti Danusan:', uploadError)
      setSaving(false)
      return setFormError('Gagal mengupload bukti Danusan.')
    }

    const { data, error } = await supabase
      .from('transactions')
      .insert([
        {
          member_id: Number(danusanMember),
          type: 'danusan',
          amount: danusanResult.total,
          profit: danusanResult.profit,
          vendor: danusanResult.vendor,
          items: danusanItems.filter((item) => item.quantity > 0),
          proof_url: filePath,
        },
      ])
      .select()
      .single()

    if (error) {
      console.error('Gagal menyimpan Danusan:', error)
      await removeProof(filePath)
      setSaving(false)
      return setFormError('Gagal menyimpan Danusan ke database.')
    }

    setDanusanTransactions((list) => [...list, toDanusan(data)])
    setDanusanItems((items) => items.map((item) => ({ ...item, quantity: 0 })))
    setDanusanMember('')
    setDanusanProof(null)
    setSaving(false)
    setToast('Danusan + bukti disimpan')
  }

  return { updateItem, saveDanusan }
}

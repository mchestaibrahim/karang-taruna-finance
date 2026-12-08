import { MAX_PROOF_SIZE } from '../../app/config'
import { toPayment } from '../../app/mappers'
import { supabase } from '../../lib/supabaseClient'

export function createPaymentActions({
  canEdit,
  nyicilMember,
  setNyicilMember,
  paymentAmount,
  setPaymentAmount,
  nyicilProof,
  setNyicilProof,
  setSaving,
  setFormError,
  uploadProof,
  removeProof,
  setPayments,
  setToast,
}) {
  async function addPayment(event) {
    event.preventDefault()
    if (!canEdit) return setFormError('Akun ini tidak memiliki izin mencatat transaksi.')
    const amount = Number(paymentAmount)
    if (!nyicilMember) return setFormError('Pilih anggota dulu.')
    if (!(amount > 0)) return setFormError('Nominal harus lebih dari 0.')
    if (!nyicilProof) return setFormError('Upload bukti pembayaran dulu.')
    if (nyicilProof.size > MAX_PROOF_SIZE) return setFormError('Ukuran file maksimal 2 MB.')

    setSaving(true)
    setFormError('')

    let filePath
    try {
      filePath = await uploadProof('nyicil', nyicilProof)
    } catch (uploadError) {
      console.error('Gagal upload bukti:', uploadError)
      setSaving(false)
      return setFormError('Gagal mengupload bukti pembayaran.')
    }

    const { data, error } = await supabase
      .from('transactions')
      .insert([
        {
          member_id: Number(nyicilMember),
          type: 'nyicil',
          amount,
          profit: 0,
          vendor: 0,
          items: [],
          proof_url: filePath,
        },
      ])
      .select()
      .single()

    if (error) {
      console.error('Gagal menyimpan pembayaran:', error)
      await removeProof(filePath)
      setSaving(false)
      return setFormError('Gagal menyimpan pembayaran ke database.')
    }

    setPayments((list) => [...list, toPayment(data)])
    setNyicilMember('')
    setPaymentAmount('')
    setNyicilProof(null)
    setSaving(false)
    setToast('Pembayaran + bukti disimpan')
  }

  return { addPayment }
}

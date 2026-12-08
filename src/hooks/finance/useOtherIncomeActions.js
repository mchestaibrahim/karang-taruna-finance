import { MAX_PROOF_SIZE } from '../../app/config'
import { toOtherIncome } from '../../app/mappers'
import { rupiah, todayISO } from '../../app/formatters'
import { supabase } from '../../lib/supabaseClient'

export function createOtherIncomeActions({
  canEdit,
  incomeDate,
  setIncomeDate,
  incomeType,
  setIncomeType,
  incomeSource,
  setIncomeSource,
  incomeDesc,
  setIncomeDesc,
  incomeAmount,
  setIncomeAmount,
  incomeProof,
  setIncomeProof,
  carwashLabel,
  setCarwashLabel,
  carwashAmount,
  setCarwashAmount,
  carwashMembers,
  setCarwashMembers,
  setCarwashAllocations,
  setOtherIncome,
  setSaving,
  setFormError,
  uploadProof,
  removeProof,
  setToast,
}) {
  function toggleCarwashMember(memberId) {
    setCarwashMembers((list) =>
      list.includes(memberId)
        ? list.filter((id) => id !== memberId)
        : [...list, memberId]
    )
  }

  async function saveOtherIncome(event, overrides) {
    if (event) event.preventDefault()

    const isChat = Boolean(overrides)
    const incType = overrides?.type ?? incomeType
    const isCarwash = incType === 'nyuci'
    const date = overrides?.date ?? incomeDate
    const source = overrides?.source ?? incomeSource
    const descriptionField = overrides?.description ?? incomeDesc
    const amount = isCarwash
      ? Number(carwashAmount)
      : Number(isChat ? overrides.amount : incomeAmount)
    const proofFile = overrides?.proofFile ?? incomeProof
    const carwashLabelClean = carwashLabel.trim() || 'Nyuci'

    const fail = (message) => {
      if (isChat) return { ok: false, error: message }
      setFormError(message)
      return { ok: false, error: message }
    }

    if (!canEdit) return fail('Akun ini tidak memiliki izin mencatat pemasukan.')
    if (!date) return fail('Pilih tanggal pemasukan.')

    if (isCarwash) {
      if (isChat) {
        return fail(
          'Pemasukan jenis Nyuci belum didukung lewat chat karena perlu memilih anggota yang hadir. Catat manual di halaman Pemasukan Lainnya.'
        )
      }
      if (!(amount > 0)) return fail('Isi total hasil car wash dulu.')
      if (carwashMembers.length === 0) {
        return fail('Pilih minimal satu anggota yang hadir nyuci.')
      }
    } else {
      if (!descriptionField.trim()) return fail('Isi keterangan pemasukan.')
      if (!(amount > 0)) return fail('Nominal harus lebih dari 0.')
    }

    if (proofFile && proofFile.size > MAX_PROOF_SIZE) {
      return fail('Ukuran file maksimal 2 MB.')
    }

    setSaving(true)
    if (!isChat) setFormError('')

    let filePath = null
    try {
      if (proofFile) filePath = await uploadProof('pemasukan-lainnya', proofFile)
    } catch (uploadError) {
      console.error('Gagal upload bukti pemasukan:', uploadError)
      setSaving(false)
      return fail('Gagal mengupload bukti pemasukan.')
    }

    // Keep each allocation at or below an even share; any remainder stays unallocated.
    const perPerson = isCarwash
      ? Math.floor(amount / carwashMembers.length)
      : 0
    const description = isCarwash
      ? `Car Wash ${carwashLabelClean} (${carwashMembers.length} orang hadir)`
      : descriptionField.trim()

    const { data, error } = await supabase
      .from('other_income')
      .insert([
        {
          income_date: date,
          income_type: incType,
          source_name: isCarwash ? carwashLabelClean : source.trim() || null,
          description,
          amount,
          proof_url: filePath,
        },
      ])
      .select()
      .single()

    if (error) {
      console.error('Gagal menyimpan pemasukan lainnya:', error)
      if (filePath) await removeProof(filePath)
      setSaving(false)
      return fail('Gagal menyimpan pemasukan ke database.')
    }

    if (isCarwash) {
      const rows = carwashMembers.map((memberId) => ({
        income_id: data.id,
        member_id: memberId,
        amount: perPerson,
        other_income_id: data.id,
        carwash_day: carwashLabelClean,
      }))
      const { data: allocationData, error: allocationError } = await supabase
        .from('carwash_allocations')
        .insert(rows)
        .select()

      if (allocationError) {
        console.error('Gagal menyimpan pembagian nyuci:', allocationError)
        // Avoid leaving an income record without its member allocations.
        await supabase.from('other_income').delete().eq('id', data.id)
        if (filePath) await removeProof(filePath)
        setSaving(false)
        return fail(
          'Gagal membagi hasil nyuci ke anggota. Pastikan tabel carwash_allocations sudah punya kolom other_income_id dan carwash_day (lihat SQL yang disertakan).'
        )
      }

      setCarwashAllocations((list) => [...list, ...allocationData])
    }

    setOtherIncome((list) => [...list, toOtherIncome(data)])
    if (!isChat) {
      setIncomeDate(todayISO())
      setIncomeType('nyuci')
      setIncomeSource('')
      setIncomeDesc('')
      setIncomeAmount('')
      setIncomeProof(null)
      setCarwashLabel('Day 1')
      setCarwashAmount('')
      setCarwashMembers([])
    }

    setSaving(false)
    setToast(
      isCarwash
        ? `Nyuci disimpan, ${rupiah(perPerson)} dipotong ke ${carwashMembers.length} anggota`
        : 'Pemasukan lainnya disimpan'
    )
    return { ok: true }
  }

  return { toggleCarwashMember, saveOtherIncome }
}

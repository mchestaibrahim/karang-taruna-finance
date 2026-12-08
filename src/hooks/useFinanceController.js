import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAudit } from './useAudit'
import { useChatAssistant } from './useChatAssistant'
import { useNotifications } from './useNotifications'
import {
  DEFAULT_TARGET,
  EXPENSE_CATEGORIES,
  MAX_PROOF_SIZE,
  MIN_REJECT_REASON,
  MIN_VOID_REASON,
  PRODUCTS,
  PROOF_BUCKET,
} from '../app/config'
import { describeAudit, downloadFile, findPossibleDuplicate, proofPath } from '../app/helpers'
import { toDanusan, toExpense, toOtherIncome, toPayment } from '../app/mappers'
import { scanReceiptWithAI } from '../app/receiptScan'
import {
  currentMonthKey,
  monthKeyFromTime,
  monthLabel,
  newDanusanItems,
  rupiah,
  todayISO,
} from '../app/formatters'
import {
  buildAllTransactions,
  buildChartData,
  calculateDanusanResult,
  calculateFinancialTotals,
  calculateMemberStats,
  filterTransactions,
  summarizeReportTransactions,
} from '../app/financeAnalytics'
import { createDanusanActions } from './finance/useDanusanActions'
import { createMemberActions } from './finance/useMemberActions'
import { createOtherIncomeActions } from './finance/useOtherIncomeActions'
import { createPaymentActions } from './finance/usePaymentActions'

export function useFinanceController({ page, setPage, role, userId, logout }) {

  const { auditRows, auditLoading, auditError } = useAudit({ page, role })

  const [members, setMembers] = useState([])
  const [payments, setPayments] = useState([])
  const [danusanTransactions, setDanusanTransactions] = useState([])
  const [expenses, setExpenses] = useState([])
  const [otherIncome, setOtherIncome] = useState([])
  const [carwashAllocations, setCarwashAllocations] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [loadErrorAt, setLoadErrorAt] = useState(null)
  const [saving, setSaving] = useState(false)
  const [dataReports, setDataReports] = useState([])
  const [reportError, setReportError] = useState('')
  const [reportBusy, setReportBusy] = useState(false)
  const [reportBusyId, setReportBusyId] = useState(null)

  // Form anggota
  const [newName, setNewName] = useState('')
  const [newTarget, setNewTarget] = useState(String(DEFAULT_TARGET))
  const [search, setSearch] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editTarget, setEditTarget] = useState('')

  // Form nyicil
  const [nyicilMember, setNyicilMember] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [nyicilProof, setNyicilProof] = useState(null)

  // Form danusan
  const [danusanMember, setDanusanMember] = useState('')
  const [danusanItems, setDanusanItems] = useState(() => newDanusanItems(PRODUCTS))
  const [danusanProof, setDanusanProof] = useState(null)

  // Form pengeluaran
  const [expDate, setExpDate] = useState(todayISO)
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0])
  const [expDesc, setExpDesc] = useState('')
  const [expKegiatan, setExpKegiatan] = useState('')
  const [expAmount, setExpAmount] = useState('')
  const [expProof, setExpProof] = useState(null)
  // Form pemasukan lainnya
const [incomeDate, setIncomeDate] = useState(todayISO)
const [incomeType, setIncomeType] = useState('nyuci')
const [incomeSource, setIncomeSource] = useState('')
const [incomeDesc, setIncomeDesc] = useState('')
const [incomeAmount, setIncomeAmount] = useState('')
const [incomeProof, setIncomeProof] = useState(null)
// Form pembagian Nyuci
const [carwashLabel, setCarwashLabel] = useState('Day 1')
const [carwashAmount, setCarwashAmount] = useState('')
const [carwashMembers, setCarwashMembers] = useState([])
 // Filter transaksi
const [txMember, setTxMember] = useState('')
const [txType, setTxType] = useState('all')
const [txStatus, setTxStatus] = useState('all')
const [txSearch, setTxSearch] = useState('')
const [txSort, setTxSort] = useState('date-desc')

// Filter log aktivitas
const [logSearch, setLogSearch] = useState('')

  // Laporan bulanan
  const [reportMonth, setReportMonth] = useState(currentMonthKey)

  // Pembatalan
  const [voidTarget, setVoidTarget] = useState(null)
  const [voidReason, setVoidReason] = useState('')
  const [voidError, setVoidError] = useState('')
  const [voidBusy, setVoidBusy] = useState(false)

  // Persetujuan pengeluaran
  const [approveBusyId, setApproveBusyId] = useState(null)
  const [rejectTarget, setRejectTarget] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectError, setRejectError] = useState('')
  const [rejectBusy, setRejectBusy] = useState(false)

  // Pesan
  const [formError, setFormError] = useState('')
  const [toast, setToast] = useState('')

  // AI Receipt Scanner (form Pengeluaran)
  const [aiScanBusy, setAiScanBusy] = useState(false)
  const [aiScanError, setAiScanError] = useState('')
  const [aiScanResult, setAiScanResult] = useState(null)

  const canEdit = role === 'bendahara'
  // Pengurus berperan sebagai verifikator: tidak bisa input transaksi, tapi
  // bisa menyetujui/menolak pengeluaran yang dicatat bendahara. Ini yang
  // mencegah satu orang pegang kendali penuh atas uang kas.
  const canApprove = role === 'pengurus'

  useEffect(() => {
    if (!userId || !role) return undefined

    let cancelled = false
    supabase.from('data_reports').select('*').order('created_at', { ascending: false }).then(({ data, error }) => {
      if (cancelled) return
      if (error) {
        setReportError('Fitur laporan belum tersedia. Jalankan migration data_reports di Supabase.')
        return
      }
      setReportError('')
      setDataReports(data || [])
    })
    return () => { cancelled = true }
  }, [userId, role])

  /* ----- Muat data (hanya kalau sudah login dan punya peran) ----- */

  useEffect(() => {
    if (!userId || !role) {
      // Kosongkan data lama saat logout / belum ada peran, sebelum efek ini
      // fetch ulang begitu userId atau role berubah. Pola reset-lalu-fetch
      // standar untuk data fetching manual, bukan derived state dari render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMembers([])
      setPayments([])
      setDanusanTransactions([])
      setExpenses([])
      setOtherIncome([])
      return
    }

    let cancelled = false

    async function loadAll() {
      setLoading(true)
      setLoadError('')
      setLoadErrorAt(null)

      const [
  membersRes,
  txRes,
  expRes,
  incomeRes,
  carwashRes,
] = await Promise.all([
  supabase.from('members').select('*').order('id', { ascending: true }),
  supabase.from('transactions').select('*').order('id', { ascending: true }),
  supabase.from('expenses').select('*').order('id', { ascending: true }),
  supabase.from('other_income').select('*').order('id', { ascending: true }),
  supabase
    .from('carwash_allocations')
    .select('*')
    .order('id', { ascending: true }),
])

      if (cancelled) return

      const failed =
  membersRes.error ||
  txRes.error ||
  expRes.error ||
  incomeRes.error ||
  carwashRes.error

      if (failed) {
        console.error('Gagal memuat data:', failed)
        setLoadError('Gagal memuat data dari database. Periksa koneksi lalu muat ulang halaman.')
        setLoadErrorAt(Date.now())
        setLoading(false)
        return
      }

      setMembers(membersRes.data)
      setPayments(txRes.data.filter((r) => r.type === 'nyicil').map(toPayment))
      setDanusanTransactions(txRes.data.filter((r) => r.type === 'danusan').map(toDanusan))
      setExpenses(expRes.data.map(toExpense))
setOtherIncome(incomeRes.data.map(toOtherIncome))
setCarwashAllocations(carwashRes.data)
setLoading(false)
    }

    loadAll()

    return () => {
      cancelled = true
    }
  }, [userId, role])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2200)
    return () => clearTimeout(timer)
  }, [toast])

  function goTo(id) {
    const memberPages = ['dashboard', 'kegiatan', 'anggota', 'transaksi', 'laporan', 'data-reports', 'organisasi', 'kepanitiaan']
    if ((role === 'member' && !memberPages.includes(id)) || (role === 'pengurus' && id === 'data-reports')) {
      setPage('dashboard')
      setToast('Halaman tersebut tidak tersedia untuk peran akun ini.')
      return
    }
    setPage(id)
    setFormError('')
    setEditingId(null)
  }

  async function handleLogout() {
    await logout()
    setPage('dashboard')
  }

  async function submitDataReport(report) {
    if (role !== 'member') {
      setReportError('Hanya Member yang dapat mengirim laporan dari halaman ini.')
      return false
    }
    const allowedTables = ['transactions', 'expenses', 'other_income', 'members']
    if (!allowedTables.includes(report.target.table)) {
      setReportError('Jenis data yang dilaporkan tidak valid.')
      return false
    }
    setReportBusy(true)
    setReportError('')
    const { data, error } = await supabase.from('data_reports').insert({
      reporter_id: userId,
      record_table: report.target.table,
      record_id: String(report.target.id),
      record_label: report.target.label,
      report_type: report.type,
      description: report.description.trim(),
      additional_note: report.additionalNote.trim() || null,
      status: 'pending',
    }).select().single()
    setReportBusy(false)
    if (error) {
      console.error('Gagal mengirim laporan data:', error)
      setReportError('Laporan gagal dikirim. Coba lagi setelah migration tersedia.')
      return false
    }
    setDataReports((list) => [data, ...list])
    setToast('Laporan terkirim, menunggu ditinjau Bendahara')
    return true
  }

  async function reviewDataReport(report) {
    if (!canEdit) return
    setReportBusyId(report.id)
    const reviewedAt = new Date().toISOString()
    const { data, error } = await supabase.from('data_reports').update({
      status: 'reviewed',
      reviewed_at: reviewedAt,
      reviewed_by: userId,
    }).eq('id', report.id).eq('status', 'pending').select().single()
    setReportBusyId(null)
    if (error) {
      setReportError('Status laporan gagal diperbarui.')
      return
    }
    setDataReports((list) => list.map((item) => item.id === report.id ? data : item))
  }

  /* ----- Data turunan ----- */

  const activeMembers = members.filter((m) => m.active !== false)

  // Hanya catatan yang TIDAK dibatalkan yang dihitung
  const livePayments = payments.filter((p) => !p.voided)
  const liveDanusan = danusanTransactions.filter((t) => !t.voided)
  // Pengeluaran yang dihitung ke kas: tidak dibatalkan DAN sudah disetujui.
  // Yang masih menunggu atau ditolak sengaja tidak mengurangi saldo, supaya
  // saldo kas selalu mencerminkan uang yang benar-benar sudah keluar & sah.
  // Dimemo supaya jadi dependency yang stabil untuk memo lain (notifications,
  // dashboardCategoryBreakdown), bukan array baru di setiap render.
  const liveExpenses = useMemo(
    () => expenses.filter((x) => !x.voided && x.status === 'approved'),
    [expenses]
  )
  const pendingExpenses = useMemo(
    () => expenses.filter((x) => !x.voided && x.status === 'pending'),
    [expenses]
  )

  // ID pemasukan lainnya yang sudah dibatalkan. Dipakai supaya potongan
  // Nyuci yang induknya dibatalkan otomatis tidak lagi dihitung ke anggota,
  // tanpa perlu menghapus baris carwash_allocations itu sendiri.
  const voidedIncomeIds = useMemo(
    () => new Set(otherIncome.filter((x) => x.voided).map((x) => x.id)),
    [otherIncome]
  )

  const stats = useMemo(
    () => calculateMemberStats({ members, payments, danusanTransactions, carwashAllocations, voidedIncomeIds }),
    [members, payments, danusanTransactions, carwashAllocations, voidedIncomeIds]
  )

  const activeStats = stats.filter((s) => s.aktif)

  const {
    totalNyicil,
    totalDanusan,
    totalBati,
    totalVendor,
    totalOtherIncome,
    totalMasuk,
    totalKeluar,
    totalPending,
    setorVendor,
    vendorBelumDisetor,
    saldoKas,
    saldoBersih,
  } = calculateFinancialTotals({
    payments,
    danusanTransactions,
    otherIncome,
    approvedExpenses: liveExpenses,
    pendingExpenses,
  })

  const lunasCount = activeStats.filter((s) => s.lunas).length
  const totalTarget = activeStats.reduce((sum, s) => sum + s.target, 0)
  const totalCollected = activeStats.reduce(
    (sum, s) => sum + Math.min(s.total, s.target),
    0
  )
  const belumLunas = activeStats
    .filter((s) => !s.lunas)
    .sort((a, b) => b.sisa - a.sisa)

  const nameOfMember = (id) =>
    members.find((m) => m.id === id)?.name ?? '(anggota tidak ditemukan)'

  // Baris carwash_allocations milik satu catatan Pemasukan Lainnya (Nyuci),
  // dipakai untuk menampilkan rincian siapa saja yang kepotong di riwayat.
  const carwashAllocationsFor = (incomeId) =>
    carwashAllocations.filter((a) => a.other_income_id === incomeId)

  const allTransactions = useMemo(
    () => buildAllTransactions({ members, payments, danusanTransactions, expenses, otherIncome }),
    [members, payments, danusanTransactions, expenses, otherIncome]
  )

  const {
    notifOpen,
    setNotifOpen,
    readNotifIds,
    notifications,
    unreadNotifCount,
    markAllNotifsRead,
  } = useNotifications({ pendingExpenses, expenses, allTransactions, loadError, loadErrorAt })

 const filteredTx = filterTransactions(allTransactions, {
  search: txSearch,
  type: txType,
  member: txMember,
  status: txStatus,
  sort: txSort,
})

  // Nominal yang belum disetujui tidak dihitung ke ringkasan masuk/keluar,
  // supaya angka di halaman Transaksi selalu selaras dengan Dashboard.
  const filteredMasuk = filteredTx
    .filter((t) => !t.voided && t.kind !== 'pengeluaran')
    .reduce((sum, t) => sum + t.amount, 0)
  const filteredKeluar = filteredTx
    .filter((t) => !t.voided && t.kind === 'pengeluaran' && t.status === 'approved')
    .reduce((sum, t) => sum + t.amount, 0)

  const chartData = useMemo(() => buildChartData(allTransactions), [allTransactions])

  const filteredStats = stats.filter((s) =>
    s.name.toLowerCase().includes(search.trim().toLowerCase())
  )

  // Data untuk halaman Laporan Bulanan: semua transaksi sah (tidak dibatalkan,
  // dan khusus pengeluaran hanya yang sudah disetujui) pada bulan yang dipilih.
  const reportTransactions = useMemo(
    () =>
      allTransactions.filter(
        (t) =>
          !t.voided &&
          (t.kind !== 'pengeluaran' || t.status === 'approved') &&
          monthKeyFromTime(t.sortTime) === reportMonth
      ),
    [allTransactions, reportMonth]
  )

  const reportSummary = useMemo(
    () => summarizeReportTransactions(reportTransactions),
    [reportTransactions]
  )
  const {
    reportMasuk,
    reportKeluar,
    reportBati,
    reportVendor,
    reportSaldo,
    reportNyicilCount,
    reportDanusanCount,
    reportByCategory,
  } = reportSummary

  function reportSummaryText() {
    const lines = [
      `Laporan Keuangan Karang Taruna - ${monthLabel(reportMonth)}`,
      '',
      `Uang masuk: ${rupiah(reportMasuk)} (${reportNyicilCount} nyicil, ${reportDanusanCount} danusan)`,
      `Bati Karang Taruna: ${rupiah(reportBati)}`,
      `Bagian vendor bulan ini: ${rupiah(reportVendor)}`,
      `Pengeluaran (disetujui): ${rupiah(reportKeluar)}`,
      `Saldo bulan ini: ${rupiah(reportSaldo)}`,
    ]

    if (reportByCategory.length > 0) {
      lines.push('', 'Rincian pengeluaran per kategori:')
      reportByCategory.forEach(([cat, amount]) => {
        lines.push(`- ${cat}: ${rupiah(amount)}`)
      })
    }

    if (belumLunas.length > 0) {
      lines.push('', `Anggota belum lunas (status terkini, ${belumLunas.length} orang):`)
      belumLunas.slice(0, 10).forEach((m) => {
        lines.push(`- ${m.name}: sisa ${rupiah(m.sisa)}`)
      })
      if (belumLunas.length > 10) {
        lines.push(`- dan ${belumLunas.length - 10} lainnya`)
      }
    }

    if (vendorBelumDisetor > 0) {
      lines.push('', `Perhatian: vendor belum disetor ${rupiah(vendorBelumDisetor)}.`)
    }

    return lines.join('\n')
  }

  async function copyReportSummary() {
    try {
      await navigator.clipboard.writeText(reportSummaryText())
      setToast('Ringkasan disalin, siap ditempel ke WhatsApp/rapat')
    } catch (copyError) {
      console.error('Gagal menyalin ringkasan:', copyError)
      setToast('Gagal menyalin. Coba lagi atau salin manual.')
    }
  }

  const danusanResult = useMemo(
    () => calculateDanusanResult(danusanItems, PRODUCTS),
    [danusanItems]
  )

  const nyicilTarget = stats.find((s) => String(s.id) === nyicilMember)

  // Ringkasan kategori pengeluaran bulan berjalan, untuk dashboard.
  const dashboardCategoryBreakdown = useMemo(() => {
    const thisMonth = currentMonthKey()
    const grouped = {}
    liveExpenses
      .filter((x) => monthKeyFromTime(x.sortTime) === thisMonth)
      .forEach((x) => {
        grouped[x.category] = (grouped[x.category] || 0) + x.amount
      })
    return Object.entries(grouped).sort((a, b) => b[1] - a[1])
  }, [liveExpenses])

  const memberActions = createMemberActions({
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
  })
  const paymentActions = createPaymentActions({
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
  })
  const danusanActions = createDanusanActions({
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
  })

  /* ----- Bukti (bucket privat, link sementara) ----- */

  async function openProof(value) {
    const path = proofPath(value)
    if (!path) return

    // Buka tab dulu (masih dalam klik pengguna) supaya tidak diblokir popup blocker.
    const tab = window.open('', '_blank')

    const { data, error } = await supabase.storage
      .from(PROOF_BUCKET)
      .createSignedUrl(path, 120)

    if (error || !data?.signedUrl) {
      console.error('Gagal membuka bukti:', error)
      if (tab) tab.close()
      setToast('Gagal membuka bukti')
      return
    }

    if (tab) {
      tab.opener = null
      tab.location.href = data.signedUrl
    } else {
      setToast('Izinkan pop-up di browser untuk melihat bukti')
    }
  }

  // Upload file bukti. Mengembalikan path file, atau melempar error.
  async function uploadProof(folder, file) {
    if (file.size > MAX_PROOF_SIZE) throw new Error('Ukuran file maksimal 2 MB.')
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-')
    const filePath = `${folder}/${crypto.randomUUID()}-${safeName}`

    const { error } = await supabase.storage
      .from(PROOF_BUCKET)
      .upload(filePath, file, { contentType: file.type, upsert: false })

    if (error) throw error
    return filePath
  }

  function removeProof(filePath) {
    // Dipakai kalau upload sudah berhasil tapi simpan catatan gagal.
    return supabase.storage.from(PROOF_BUCKET).remove([filePath])
  }

  /* ----- Pembatalan ----- */

  function askVoid(target) {
    if (!canEdit) return setToast('Akun ini tidak memiliki izin mengubah data.')
    setVoidTarget(target)
    setVoidReason('')
    setVoidError('')
  }

  function closeVoid() {
    setVoidTarget(null)
  }

  async function confirmVoid(e) {
    e.preventDefault()
    if (!canEdit) return setVoidError('Akun ini tidak memiliki izin mengubah data.')
    const reason = voidReason.trim()

    if (reason.length < MIN_VOID_REASON) {
      return setVoidError(`Tulis alasan pembatalan (minimal ${MIN_VOID_REASON} huruf).`)
    }

    setVoidBusy(true)
    setVoidError('')

    const table =
  voidTarget.kind === 'pengeluaran'
    ? 'expenses'
    : voidTarget.kind === 'pemasukan-lainnya'
      ? 'other_income'
      : 'transactions'

    const { data, error } = await supabase
      .from(table)
      .update({ voided_at: new Date().toISOString(), void_reason: reason })
      .eq('id', voidTarget.id)
      .select()
      .single()

    setVoidBusy(false)

    if (error) {
      console.error('Gagal membatalkan:', error)
      return setVoidError('Gagal membatalkan. Pastikan kamu login sebagai bendahara.')
    }

    const swap = (convert) => (list) =>
      list.map((item) => (item.id === voidTarget.id ? convert(data) : item))

    if (voidTarget.kind === 'nyicil') setPayments(swap(toPayment))
    if (voidTarget.kind === 'danusan') setDanusanTransactions(swap(toDanusan))
    if (voidTarget.kind === 'pengeluaran') setExpenses(swap(toExpense))
      if (voidTarget.kind === 'pemasukan-lainnya') {
  setOtherIncome(swap(toOtherIncome))
}

    setVoidTarget(null)
    setToast('Catatan dibatalkan')
  }

  /* ----- Persetujuan pengeluaran (khusus pengurus/verifikator) ----- */

 async function approveExpense(expense) {
  if (role !== 'pengurus') {
    setToast('Akun ini bukan pengurus.')
    return
  }

  setApproveBusyId(expense.id)

  const { data, error } = await supabase.rpc('review_expense', {
    p_expense_id: expense.id,
    p_status: 'approved',
    p_reason: null,
  })

  setApproveBusyId(null)

  if (error) {
    console.error('Gagal menyetujui:', error)
    setToast(`Gagal menyetujui: ${error.message}`)
    return
  }

  setExpenses((list) =>
    list.map((x) => (x.id === expense.id ? toExpense(data) : x))
  )

  setToast('Pengeluaran disetujui')
}
  function askReject(expense) {
    setRejectTarget(expense)
    setRejectReason('')
    setRejectError('')
  }

  function closeReject() {
    setRejectTarget(null)
  }

 async function confirmReject(e) {
  e.preventDefault()

  if (role !== 'pengurus') {
    return setRejectError('Akun ini bukan pengurus.')
  }

  const reason = rejectReason.trim()

  if (reason.length < MIN_REJECT_REASON) {
    return setRejectError(
      `Tulis alasan penolakan (minimal ${MIN_REJECT_REASON} huruf).`
    )
  }

  setRejectBusy(true)
  setRejectError('')

  const { data, error } = await supabase.rpc('review_expense', {
    p_expense_id: rejectTarget.id,
    p_status: 'rejected',
    p_reason: reason,
  })

  setRejectBusy(false)

  if (error) {
    console.error('Gagal menolak:', error)
    return setRejectError(`Gagal menolak: ${error.message}`)
  }

  setExpenses((list) =>
    list.map((x) => (x.id === rejectTarget.id ? toExpense(data) : x))
  )

  setRejectTarget(null)
  setToast('Pengeluaran ditolak')
}

  const otherIncomeActions = createOtherIncomeActions({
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
  })
  const { saveOtherIncome } = otherIncomeActions

  const chatAssistant = useChatAssistant({
    role,
    canEdit,
    canApprove,
    totals: { totalMasuk, totalKeluar, saldoBersih, totalPending, vendorBelumDisetor },
    pendingExpenses,
    belumLunas,
    categories: EXPENSE_CATEGORIES,
    actions: { saveExpense, saveOtherIncome, approveExpense },
    setExpenses,
    setToast,
  })

  /* ----- Aksi: pengeluaran ----- */

  // AI Receipt Scanner: membaca nota lewat scanReceiptWithAI (fungsi ini
  // memanggil Supabase Edge Function "scan-receipt" -- lihat catatan di
  // definisinya). Hasilnya selalu ditampilkan dulu untuk dikoreksi/disetujui
  // pengguna, tidak pernah langsung menimpa form atau tersimpan ke database.
  async function handleAiScan() {
    if (!expProof) {
      setAiScanError('Pilih file nota dulu sebelum membaca dengan AI.')
      return
    }
    if (expProof.size > MAX_PROOF_SIZE) {
      setAiScanError('Ukuran file nota maksimal 2 MB.')
      return
    }

    setAiScanBusy(true)
    setAiScanError('')
    setAiScanResult(null)

    try {
      const result = await scanReceiptWithAI(expProof, EXPENSE_CATEGORIES)
      setAiScanResult({
        tanggal: result?.tanggal || expDate,
        vendor: result?.vendor || '',
        deskripsi: result?.deskripsi || '',
        nominal: result?.nominal != null ? String(result.nominal) : '',
        kategori: EXPENSE_CATEGORIES.includes(result?.kategori)
          ? result.kategori
          : EXPENSE_CATEGORIES[0],
      })
    } catch (scanError) {
      console.error('Gagal membaca nota dengan AI:', scanError)
      setAiScanError(
        'Fitur pembaca AI belum aktif untuk proyek ini. Perlu men-deploy Edge Function "scan-receipt" dulu di Supabase (lihat catatan setup).'
      )
    } finally {
      setAiScanBusy(false)
    }
  }

  function applyAiScanResult() {
    if (!aiScanResult) return
    if (aiScanResult.tanggal) setExpDate(aiScanResult.tanggal)
    if (aiScanResult.kategori) setExpCategory(aiScanResult.kategori)
    const desc = [aiScanResult.vendor, aiScanResult.deskripsi].filter(Boolean).join(' - ')
    if (desc) setExpDesc(desc)
    if (aiScanResult.nominal) setExpAmount(aiScanResult.nominal)
    setAiScanResult(null)
    setToast('Data dari AI diterapkan ke form, cek lagi sebelum menyimpan')
  }

  function discardAiScanResult() {
    setAiScanResult(null)
    setAiScanError('')
  }

  // Kemungkinan duplikat: heuristik lokal, dihitung ulang tiap tanggal/nominal
  // di form berubah. Lihat findPossibleDuplicate().
  const possibleExpenseDuplicate = useMemo(
    () => findPossibleDuplicate(expenses, { amount: Number(expAmount), date: expDate }),
    [expenses, expAmount, expDate]
  )

  // `overrides` diisi kalau dipanggil dari AI Assistant (chat), bukan dari
  // form manual. Kalau ada overrides: validasi pakai data dari chat, jangan
  // reset field form (form tidak sedang dipakai), dan kembalikan
  // {ok, error} alih-alih menulis ke formError, supaya chat bisa
  // menampilkan pesannya sendiri.
  async function saveExpense(e, overrides) {
    if (e) e.preventDefault()

    const isChat = Boolean(overrides)
    const date = overrides?.date ?? expDate
    const category = overrides?.category ?? expCategory
    const description = overrides?.description ?? expDesc
    const amount = isChat ? Number(overrides.amount) : Number(expAmount)
    const proofFile = overrides?.proofFile ?? expProof

    const fail = (msg) => {
      if (isChat) return { ok: false, error: msg }
      setFormError(msg)
      return { ok: false, error: msg }
    }

    if (!canEdit) return fail('Akun ini tidak memiliki izin mencatat pengeluaran.')

    if (!date) return fail('Pilih tanggal pengeluaran.')
    if (!description.trim()) return fail('Isi keterangan pengeluaran.')
    if (!(amount > 0)) return fail('Nominal harus lebih dari 0.')
    if (!proofFile) return fail('Upload nota atau bukti pengeluaran dulu.')
    if (proofFile.size > MAX_PROOF_SIZE) {
      return fail('Ukuran file maksimal 2 MB.')
    }

    setSaving(true)
    if (!isChat) setFormError('')

    let filePath
    try {
      filePath = await uploadProof('pengeluaran', proofFile)
    } catch (uploadError) {
      console.error('Gagal upload nota:', uploadError)
      setSaving(false)
      return fail('Gagal mengupload nota pengeluaran.')
    }

    // Pengeluaran baru selalu masuk sebagai 'pending' -- baru dihitung ke
    // kas setelah pengurus (verifikator) menyetujuinya. Ini yang mencegah
    // uang keluar tanpa ada yang mengecek selain bendahara sendiri.
    const { data, error } = await supabase
      .from('expenses')
      .insert([
        {
          expense_date: date,
          category,
          description: description.trim(),
          amount,
          proof_url: filePath,
          status: 'pending',
          kegiatan_id: overrides?.kegiatanId ?? (expKegiatan ? Number(expKegiatan) : null),
        },
      ])
      .select()
      .single()

    if (error) {
      console.error('Gagal menyimpan pengeluaran:', error)
      await removeProof(filePath)
      setSaving(false)
      return fail(
        error.message?.startsWith('Kegiatan')
          ? error.message
          : 'Gagal menyimpan pengeluaran ke database.'
      )
    }

    setExpenses((list) => [...list, toExpense(data)])

    if (!isChat) {
      setExpDate(todayISO())
      setExpDesc('')
      setExpKegiatan('')
      setExpAmount('')
      setExpProof(null)
      setAiScanResult(null)
      setAiScanError('')
    }

    setSaving(false)
    setToast('Pengeluaran dikirim, menunggu persetujuan pengurus')
    return { ok: true }
  }
  /* ----- Aksi: ekspor ----- */

  function exportBackup() {
    const data = {
      app: 'kt-finance',
      version: 3,
      exportedAt: new Date().toISOString(),
      members,
      payments,
      danusan: danusanTransactions,
      expenses,
      otherIncome,
    }
    const date = new Date().toISOString().slice(0, 10)
    downloadFile(
      `kt-finance-arsip-${date}.json`,
      JSON.stringify(data, null, 2),
      'application/json'
    )
    setToast('Arsip diunduh')
  }

  function exportCsv() {
    const rows = [
      [
        'Tanggal',
        'Nama/Kategori',
        'Jenis',
        'Detail',
        'Nominal',
        'Bati',
        'Vendor',
        'Status Persetujuan',
        'Status',
        'Alasan batal',
      ],
      ...filteredTx.map((t) => [
        t.date,
        t.name,
        t.type,
        t.detail,
        t.kind === 'pengeluaran' ? -t.amount : t.amount,
        t.profit ?? '',
        t.vendor ?? '',
        t.kind === 'pengeluaran' ? t.status : '-',
        t.voided ? 'Dibatalkan' : 'Sah',
        t.voidReason || t.rejectReason || '',
      ]),
    ]
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')

    downloadFile('transaksi-karang-taruna.csv', '\uFEFF' + csv, 'text/csv;charset=utf-8')
    setToast('CSV diunduh')
  }



  

  

  

  
  
  

  

  
const filteredAuditRows = auditRows.filter((row) => {
  const query = logSearch.trim().toLowerCase()

  if (!query) return true

  const activity = describeAudit(row, nameOfMember)

  return [
    row.actor_email,
    row.action,
    row.table_name,
    activity,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(query)
})
  


  return {
    auditRows,
    auditLoading,
    auditError,
    members,
    setMembers,
    payments,
    setPayments,
    danusanTransactions,
    setDanusanTransactions,
    expenses,
    setExpenses,
    otherIncome,
    setOtherIncome,
    carwashAllocations,
    setCarwashAllocations,
    loading,
    setLoading,
    loadError,
    setLoadError,
    loadErrorAt,
    setLoadErrorAt,
    saving,
    setSaving,
    dataReports,
    reportError,
    reportBusy,
    reportBusyId,
    newName,
    setNewName,
    newTarget,
    setNewTarget,
    search,
    setSearch,
    editingId,
    setEditingId,
    editName,
    setEditName,
    editTarget,
    setEditTarget,
    nyicilMember,
    setNyicilMember,
    paymentAmount,
    setPaymentAmount,
    nyicilProof,
    setNyicilProof,
    danusanMember,
    setDanusanMember,
    danusanItems,
    setDanusanItems,
    danusanProof,
    setDanusanProof,
    expDate,
    setExpDate,
    expCategory,
    setExpCategory,
    expKegiatan,
    setExpKegiatan,
    expDesc,
    setExpDesc,
    expAmount,
    setExpAmount,
    expProof,
    setExpProof,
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
    txMember,
    setTxMember,
    txType,
    setTxType,
    txStatus,
    setTxStatus,
    txSearch,
    setTxSearch,
    txSort,
    setTxSort,
    logSearch,
    setLogSearch,
    reportMonth,
    setReportMonth,
    voidTarget,
    setVoidTarget,
    voidReason,
    setVoidReason,
    voidError,
    setVoidError,
    voidBusy,
    setVoidBusy,
    approveBusyId,
    setApproveBusyId,
    rejectTarget,
    setRejectTarget,
    rejectReason,
    setRejectReason,
    rejectError,
    setRejectError,
    rejectBusy,
    setRejectBusy,
    formError,
    setFormError,
    toast,
    setToast,
    aiScanBusy,
    setAiScanBusy,
    aiScanError,
    setAiScanError,
    aiScanResult,
    setAiScanResult,
    canEdit,
    canApprove,
    submitDataReport,
    reviewDataReport,
    goTo,
    handleLogout,
    activeMembers,
    livePayments,
    liveDanusan,
    liveExpenses,
    pendingExpenses,
    voidedIncomeIds,
    stats,
    activeStats,
    totalNyicil,
    totalDanusan,
    totalBati,
    totalVendor,
    totalOtherIncome,
    totalMasuk,
    totalKeluar,
    totalPending,
    setorVendor,
    vendorBelumDisetor,
    saldoKas,
    saldoBersih,
    lunasCount,
    totalTarget,
    totalCollected,
    belumLunas,
    nameOfMember,
    carwashAllocationsFor,
    allTransactions,
    notifOpen,
    setNotifOpen,
    readNotifIds,
    notifications,
    unreadNotifCount,
    markAllNotifsRead,
    filteredTx,
    filteredMasuk,
    filteredKeluar,
    chartData,
    filteredStats,
    reportTransactions,
    reportMasuk,
    reportKeluar,
    reportBati,
    reportVendor,
    reportSaldo,
    reportNyicilCount,
    reportDanusanCount,
    reportByCategory,
    reportSummaryText,
    copyReportSummary,
    danusanResult,
    nyicilTarget,
    dashboardCategoryBreakdown,
    openProof,
    uploadProof,
    removeProof,
    askVoid,
    closeVoid,
    confirmVoid,
    approveExpense,
    askReject,
    closeReject,
    confirmReject,
    chatAssistant,
    handleAiScan,
    applyAiScanResult,
    discardAiScanResult,
    possibleExpenseDuplicate,
    saveExpense,
    exportBackup,
    exportCsv,
    filteredAuditRows,
    ...memberActions,
    ...paymentActions,
    ...danusanActions,
    ...otherIncomeActions,
  }
}

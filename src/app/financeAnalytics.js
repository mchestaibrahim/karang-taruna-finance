import { VENDOR_CATEGORY } from './config.js'
import { rupiah } from './formatters.js'

const sum = (items, select = (item) => item.amount) =>
  items.reduce((total, item) => total + select(item), 0)

export function calculateMemberStats({
  members,
  payments,
  danusanTransactions,
  carwashAllocations,
  voidedIncomeIds,
}) {
  return members.map((member) => {
    const nyicil = sum(
      payments.filter((payment) => !payment.voided && payment.memberId === member.id)
    )
    const danusan = sum(
      danusanTransactions.filter(
        (transaction) => !transaction.voided && transaction.memberId === member.id
      ),
      (transaction) => transaction.profit
    )
    const carwash = sum(
      carwashAllocations.filter(
        (allocation) =>
          allocation.member_id === member.id &&
          !voidedIncomeIds.has(allocation.other_income_id)
      ),
      (allocation) => Number(allocation.amount || 0)
    )
    const total = nyicil + danusan + carwash

    return {
      ...member,
      aktif: member.active !== false,
      nyicil,
      danusan,
      carwash,
      total,
      sisa: Math.max(member.target - total, 0),
      pct: member.target > 0 ? (total / member.target) * 100 : 0,
      lunas: total >= member.target,
    }
  })
}

export function calculateFinancialTotals({
  payments,
  danusanTransactions,
  otherIncome,
  approvedExpenses,
  pendingExpenses,
}) {
  const totalNyicil = sum(payments.filter((payment) => !payment.voided))
  const liveDanusan = danusanTransactions.filter((transaction) => !transaction.voided)
  const totalDanusan = sum(liveDanusan, (transaction) => transaction.total)
  const totalBati = sum(liveDanusan, (transaction) => transaction.profit)
  const totalVendor = sum(liveDanusan, (transaction) => transaction.vendor)
  const totalOtherIncome = sum(otherIncome.filter((income) => !income.voided))
  const totalMasuk = totalNyicil + totalDanusan + totalOtherIncome
  const totalKeluar = sum(approvedExpenses)
  const totalPending = sum(pendingExpenses)
  const setorVendor = sum(
    approvedExpenses.filter((expense) => expense.category === VENDOR_CATEGORY)
  )
  const vendorBelumDisetor = Math.max(totalVendor - setorVendor, 0)

  return {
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
    saldoKas: totalMasuk - totalKeluar,
    saldoBersih: totalMasuk - totalKeluar - vendorBelumDisetor,
  }
}

export function buildAllTransactions({ members, payments, danusanTransactions, expenses, otherIncome }) {
  const nameOf = (id) => members.find((member) => member.id === id)?.name ?? '(anggota tidak ditemukan)'
  const nyicilRows = payments.map((payment) => ({
    key: `n-${payment.id}`,
    id: payment.id,
    kind: 'nyicil',
    type: 'Nyicil',
    memberId: payment.memberId,
    name: nameOf(payment.memberId),
    date: payment.date,
    sortTime: payment.sortTime,
    amount: payment.amount,
    detail: 'Pembayaran cicilan',
    status: 'approved',
    voided: payment.voided,
    voidReason: payment.voidReason,
  }))
  const danusanRows = danusanTransactions.map((transaction) => ({
    key: `d-${transaction.id}`,
    id: transaction.id,
    kind: 'danusan',
    type: 'Danusan',
    memberId: transaction.memberId,
    name: nameOf(transaction.memberId),
    date: transaction.date,
    sortTime: transaction.sortTime,
    amount: transaction.total,
    profit: transaction.profit,
    vendor: transaction.vendor,
    detail: (transaction.items || [])
      .map((item) => `${item.product} x${item.quantity}`)
      .join(', '),
    status: 'approved',
    voided: transaction.voided,
    voidReason: transaction.voidReason,
  }))
  const expenseRows = expenses.map((expense) => ({
    key: `e-${expense.id}`,
    id: expense.id,
    kind: 'pengeluaran',
    type: 'Pengeluaran',
    memberId: null,
    name: expense.category,
    date: expense.date,
    sortTime: expense.sortTime,
    amount: expense.amount,
    detail: expense.description,
    status: expense.status,
    rejectReason: expense.rejectReason,
    voided: expense.voided,
    voidReason: expense.voidReason,
  }))
  const otherIncomeRows = otherIncome.map((income) => ({
    key: `i-${income.id}`,
    id: income.id,
    kind: 'pemasukan-lainnya',
    type: 'Pemasukan Lainnya',
    memberId: null,
    name:
      income.sourceName ||
      (income.type === 'nyuci'
        ? 'Nyuci'
        : income.type === 'bantuan'
          ? 'Bantuan'
          : 'Lainnya'),
    date: income.date,
    sortTime: income.sortTime,
    amount: income.amount,
    detail: income.description,
    status: 'approved',
    voided: income.voided,
    voidReason: income.voidReason,
  }))

  return [...nyicilRows, ...danusanRows, ...expenseRows, ...otherIncomeRows].sort(
    (a, b) => b.sortTime - a.sortTime || b.id - a.id
  )
}

export function filterTransactions(transactions, { search, type, member, status, sort }) {
  const query = search.trim().toLowerCase()
  return transactions
    .filter((transaction) => {
      const matchesSearch =
        !query ||
        [
          transaction.name,
          transaction.type,
          transaction.detail,
          transaction.date,
          rupiah(transaction.amount),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query)
      const matchesType = type === 'all' || transaction.kind === type
      const matchesMember = member === '' || transaction.memberId === Number(member)
      const matchesStatus =
        status === 'all' ||
        (status === 'voided'
          ? transaction.voided
          : !transaction.voided && transaction.status === status)

      return matchesSearch && matchesType && matchesMember && matchesStatus
    })
    .sort((a, b) => {
      if (sort === 'date-asc') return a.sortTime - b.sortTime
      if (sort === 'amount-desc') return b.amount - a.amount
      if (sort === 'amount-asc') return a.amount - b.amount
      return b.sortTime - a.sortTime
    })
}

export function buildChartData(transactions) {
  const grouped = {}
  transactions
    .filter(
      (transaction) =>
        !transaction.voided &&
        (transaction.kind !== 'pengeluaran' || transaction.status === 'approved')
    )
    .forEach((transaction) => {
      if (!grouped[transaction.date]) {
        grouped[transaction.date] = { tanggal: transaction.date, masuk: 0, bati: 0, keluar: 0 }
      }
      if (transaction.kind === 'pengeluaran') {
        grouped[transaction.date].keluar += Number(transaction.amount) || 0
        return
      }
      grouped[transaction.date].masuk += Number(transaction.amount) || 0
      if (transaction.kind === 'danusan') {
        grouped[transaction.date].bati += Number(transaction.profit) || 0
      }
    })

  return Object.values(grouped).reverse()
}

export function summarizeReportTransactions(transactions) {
  const reportMasuk = sum(transactions.filter((transaction) => transaction.kind !== 'pengeluaran'))
  const reportKeluar = sum(transactions.filter((transaction) => transaction.kind === 'pengeluaran'))
  const reportBati = sum(
    transactions.filter((transaction) => transaction.kind === 'danusan'),
    (transaction) => transaction.profit || 0
  )
  const reportVendor = sum(
    transactions.filter((transaction) => transaction.kind === 'danusan'),
    (transaction) => transaction.vendor || 0
  )
  const reportByCategory = Object.entries(
    transactions
      .filter((transaction) => transaction.kind === 'pengeluaran')
      .reduce((categories, transaction) => {
        categories[transaction.name] = (categories[transaction.name] || 0) + transaction.amount
        return categories
      }, {})
  ).sort((a, b) => b[1] - a[1])

  return {
    reportMasuk,
    reportKeluar,
    reportBati,
    reportVendor,
    reportSaldo: reportMasuk - reportKeluar,
    reportNyicilCount: transactions.filter((transaction) => transaction.kind === 'nyicil').length,
    reportDanusanCount: transactions.filter((transaction) => transaction.kind === 'danusan').length,
    reportByCategory,
  }
}

export function calculateDanusanResult(items, products) {
  const result = items.reduce(
    (result, item) => {
      const product = products.find((candidate) => candidate.name === item.product)
      result.total += item.price * item.quantity
      if (product) result.profit += product.profit * item.quantity
      return result
    },
    { total: 0, profit: 0, vendor: 0 }
  )
  result.vendor = result.total - result.profit
  return result
}

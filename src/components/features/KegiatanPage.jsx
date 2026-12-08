import { useMemo, useState } from 'react'
import { Badge, Empty } from '../ui'
import { EXPENSE_CATEGORIES, VENDOR_CATEGORY } from '../../app/config'
import { rupiah } from '../../app/formatters'

const RAB_CATEGORIES = EXPENSE_CATEGORIES.filter((c) => c !== VENDOR_CATEGORY)

const STATUS = {
  draft: { label: 'Draft', tone: 'muted' },
  diajukan: { label: 'Menunggu persetujuan', tone: 'pending' },
  disetujui: { label: 'RAB disetujui', tone: 'ok' },
  selesai: { label: 'Selesai', tone: 'nyicil' },
}

function StatusBadge({ item }) {
  if (item.voided) return <Badge tone="muted">Dibatalkan</Badge>
  const s = STATUS[item.status] || STATUS.draft
  return <Badge tone={s.tone}>{s.label}</Badge>
}

function periodLabel(k) {
  if (!k.startDate && !k.endDate) return 'Tanggal belum diisi'
  if (!k.endDate || k.endDate === k.startDate) return k.startDate || k.endDate
  return `${k.startDate || '?'} s/d ${k.endDate}`
}

const emptyKegiatan = { name: '', startDate: '', endDate: '', location: '', description: '' }

export function KegiatanPage({ data }) {
  const { canEdit, canApprove, kg, expenses, members } = data
  const staff = canEdit || canApprove

  const [selectedId, setSelectedId] = useState(null)
  const [form, setForm] = useState(emptyKegiatan)
  const [message, setMessage] = useState({ type: '', text: '' })
  const [rabForm, setRabForm] = useState({ category: RAB_CATEGORIES[0], description: '', amount: '' })
  const [panitiaForm, setPanitiaForm] = useState({ jabatan: '', memberId: '', namaManual: '' })
  const [copyFrom, setCopyFrom] = useState('')
  const [reasonMode, setReasonMode] = useState('') // 'revisi' | 'batal' | ''
  const [reason, setReason] = useState('')

  const activeMembers = useMemo(() => (members || []).filter((m) => m.active !== false), [members])
  const memberName = (id) => (members || []).find((m) => m.id === id)?.name || 'Anggota'

  const visible = kg.kegiatan
  const selected = visible.find((k) => k.id === selectedId) || null
  const items = useMemo(() => kg.rabItems.filter((x) => x.kegiatanId === selectedId), [kg.rabItems, selectedId])
  const team = useMemo(() => kg.panitia.filter((x) => x.kegiatanId === selectedId), [kg.panitia, selectedId])
  const linkedCommittee = useMemo(() => {
    if (!selected?.organizationActivityId) return null
    return kg.organizationCommitteeAssignments.filter(
      (assignment) => assignment.activity_id === selected.organizationActivityId
    )
  }, [kg.organizationCommitteeAssignments, selected])

  // Realisasi: hanya pengeluaran yang sudah disetujui dan tidak dibatalkan.
  const spendingFor = (id) => expenses.filter((x) => x.kegiatanId === id && !x.voided && x.status !== 'rejected')

  function totalsFor(id) {
    const planned = kg.rabItems.filter((x) => x.kegiatanId === id).reduce((s, x) => s + x.amount, 0)
    const rows = spendingFor(id)
    const realized = rows.filter((x) => x.status === 'approved').reduce((s, x) => s + x.amount, 0)
    return { planned, realized, pending: rows.filter((x) => x.status === 'pending').reduce((s, x) => s + x.amount, 0) }
  }

  const comparison = useMemo(() => {
    if (!selected) return []
    const map = new Map()
    const row = (c) => {
      if (!map.has(c)) map.set(c, { category: c, planned: 0, realized: 0, pending: 0 })
      return map.get(c)
    }
    items.forEach((x) => { row(x.category).planned += x.amount })
    expenses
      .filter((x) => x.kegiatanId === selected.id && !x.voided && x.status !== 'rejected')
      .forEach((x) => {
        if (x.status === 'approved') row(x.category).realized += x.amount
        else row(x.category).pending += x.amount
      })
    return [...map.values()]
  }, [selected, items, expenses])

  const plannedTotal = items.reduce((s, x) => s + x.amount, 0)
  const realizedTotal = comparison.reduce((s, c) => s + c.realized, 0)
  const pendingTotal = comparison.reduce((s, c) => s + c.pending, 0)

  const locked = selected ? selected.voided : true
  const isDraft = selected?.status === 'draft' && !selected?.voided

  const say = (result, success) => {
    setMessage(result.ok ? { type: 'ok', text: success } : { type: 'error', text: result.error })
    return result.ok
  }

  async function onAddKegiatan(e) {
    e.preventDefault()
    const result = await kg.addKegiatan(form)
    if (say(result, 'Kegiatan dibuat. Isi item RAB lalu ajukan ke pengurus.')) {
      setForm(emptyKegiatan)
      setSelectedId(result.kegiatan.id)
    }
  }

  async function onAddRab(e) {
    e.preventDefault()
    if (say(await kg.addRabItem(selected.id, rabForm), 'Item RAB ditambahkan.')) {
      setRabForm((f) => ({ ...f, description: '', amount: '' }))
    }
  }

  async function onAddPanitia(e) {
    e.preventDefault()
    const result = await kg.addPanitiaRows(selected.id, [{ ...panitiaForm, memberId: panitiaForm.memberId ? Number(panitiaForm.memberId) : null }])
    if (say(result, 'Panitia ditambahkan.')) setPanitiaForm({ jabatan: '', memberId: '', namaManual: '' })
  }

  async function onCopyTeam() {
    const source = kg.panitia.filter((x) => x.kegiatanId === Number(copyFrom))
    if (source.length === 0) return setMessage({ type: 'error', text: 'Kegiatan itu belum punya panitia.' })
    const rows = source.map((x, i) => ({ jabatan: x.jabatan, memberId: x.memberId, namaManual: x.namaManual, sortOrder: i }))
    if (say(await kg.addPanitiaRows(selected.id, rows), `${rows.length} panitia disalin.`)) setCopyFrom('')
  }

  async function onUseCore() {
    if (kg.officers.length === 0) return setMessage({ type: 'error', text: 'Struktur inti belum diisi di halaman Profil & Struktur.' })
    const rows = kg.officers.map((o, i) => ({
      jabatan: o.position_title,
      memberId: o.member_id,
      namaManual: o.person_name,
      sortOrder: i,
    }))
    say(await kg.addPanitiaRows(selected.id, rows), `${rows.length} orang dari struktur inti ditambahkan.`)
  }

  async function onReasonSubmit(e) {
    e.preventDefault()
    const result = reasonMode === 'batal'
      ? await kg.voidKegiatan(selected.id, reason)
      : await kg.requestRevision(selected.id, reason)
    if (say(result, reasonMode === 'batal' ? 'Kegiatan dibatalkan.' : 'RAB dikembalikan ke bendahara untuk direvisi.')) {
      setReasonMode('')
      setReason('')
    }
  }

  const simpleAction = async (fn, success) => say(await fn(selected.id), success)

  return (
    <>
      {kg.loadError && <p className="banner banner-error" role="alert">{kg.loadError}</p>}
      {message.text && (
        <p className={`banner ${message.type === 'ok' ? 'banner-info' : 'banner-error'}`} role={message.type === 'ok' ? 'status' : 'alert'}>
          {message.text}
        </p>
      )}

      {canEdit && (
        <section className="box box-compact">
          <div className="section-head">
            <div>
              <h3>Kegiatan Baru</h3>
              <p className="hint">Buat kegiatan, susun RAB-nya, lalu ajukan ke pengurus untuk disetujui.</p>
            </div>
          </div>
          <form className="form-row" onSubmit={onAddKegiatan} noValidate>
            <label className="field">
              <span>Nama kegiatan *</span>
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Lomba 17 Agustus" />
            </label>
            <label className="field narrow">
              <span>Mulai</span>
              <input className="input" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </label>
            <label className="field narrow">
              <span>Selesai</span>
              <input className="input" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
            </label>
            <label className="field">
              <span>Lokasi</span>
              <input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </label>
            <label className="field">
              <span>Informasi kegiatan</span>
              <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </label>
            <button type="submit" className="btn btn-primary" disabled={kg.busy}>+ Buat Kegiatan</button>
          </form>
        </section>
      )}

      <section className={`box box-compact${canEdit ? ' section-gap' : ''}`}>
        <h3>Daftar Kegiatan</h3>
        {kg.loading ? (
          <Empty>Memuat kegiatan...</Empty>
        ) : visible.length === 0 ? (
          <Empty>Belum ada kegiatan.</Empty>
        ) : (
          <div className="table-wrap" role="region" aria-label="Daftar Kegiatan" tabIndex="0">
            <table className="table wide">
              <thead>
                <tr>
                  <th>Kegiatan</th>
                  <th>Waktu</th>
                  <th>Status</th>
                  <th className="num">Rencana</th>
                  <th className="num">Realisasi</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((k) => {
                  const t = totalsFor(k.id)
                  return (
                    <tr key={k.id} className={k.voided ? 'row-void' : ''}>
                      <td>
                        <strong>{k.name}</strong>
                        {k.location && <div className="sub">{k.location}</div>}
                        {k.voided && <div className="void-note"><Badge tone="muted">Dibatalkan</Badge> {k.voidReason}</div>}
                      </td>
                      <td>{periodLabel(k)}</td>
                      <td><StatusBadge item={k} /></td>
                      <td className="num">{rupiah(t.planned)}</td>
                      <td className={`num${t.planned > 0 && t.realized > t.planned ? ' neg' : ''}`}>{rupiah(t.realized)}</td>
                      <td>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSelectedId(k.id); setMessage({ type: '', text: '' }); setReasonMode('') }}>
                          {selectedId === k.id ? 'Dibuka' : 'Buka'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <section className="box box-compact section-gap kegiatan-detail">
          <div className="section-head">
            <div>
              <h3>{selected.name}</h3>
              <p className="hint">
                {periodLabel(selected)}{selected.location ? ` · ${selected.location}` : ''}
              </p>
              {selected.description && <p className="hint">{selected.description}</p>}
            </div>
            <StatusBadge item={selected} />
          </div>

          {isDraft && selected.rabNote && (
            <p className="banner banner-error" role="status">
              Pengurus meminta revisi: {selected.rabNote}
            </p>
          )}
          {selected.status === 'disetujui' && (
            <p className="hint">Disetujui oleh {selected.approvedByEmail || 'pengurus'}. Pengeluaran kegiatan ini bisa dikaitkan dari halaman Pengeluaran.</p>
          )}

          {!locked && (
            <div className="actions kegiatan-actions">
              {canEdit && isDraft && (
                <button type="button" className="btn btn-primary btn-sm" disabled={kg.busy} onClick={() => simpleAction(kg.submitRab, 'RAB diajukan ke pengurus.')}>
                  Ajukan RAB
                </button>
              )}
              {canApprove && selected.status === 'diajukan' && (
                <button type="button" className="btn btn-primary btn-sm" disabled={kg.busy} onClick={() => simpleAction(kg.approveRab, 'RAB disetujui.')}>
                  Setujui RAB
                </button>
              )}
              {canApprove && ['diajukan', 'disetujui'].includes(selected.status) && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setReasonMode('revisi'); setReason('') }}>
                  Minta revisi
                </button>
              )}
              {canEdit && selected.status === 'disetujui' && (
                <button type="button" className="btn btn-primary btn-sm" disabled={kg.busy} onClick={() => simpleAction(kg.finishKegiatan, 'Kegiatan ditandai selesai.')}>
                  Tandai selesai
                </button>
              )}
              {canEdit && (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => { setReasonMode('batal'); setReason('') }}>
                  Batalkan kegiatan
                </button>
              )}
            </div>
          )}

          {reasonMode && (
            <form className="form-row" onSubmit={onReasonSubmit} noValidate>
              <label className="field">
                <span>{reasonMode === 'batal' ? 'Alasan pembatalan' : 'Alasan revisi (akan dibaca bendahara)'}</span>
                <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Minimal 5 huruf" />
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={kg.busy}>Kirim</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReasonMode('')}>Batal</button>
            </form>
          )}

          <h4 className="kegiatan-sub">Rencana Anggaran Biaya (RAB)</h4>
          {items.length === 0 ? (
            <Empty>Belum ada item RAB.</Empty>
          ) : (
            <div className="table-wrap" role="region" aria-label="Item RAB" tabIndex="0">
              <table className="table">
                <thead>
                  <tr>
                    <th>Kategori</th>
                    <th>Keterangan</th>
                    <th className="num">Rencana</th>
                    {canEdit && isDraft && <th />}
                  </tr>
                </thead>
                <tbody>
                  {items.map((x) => (
                    <tr key={x.id}>
                      <td><Badge tone="pengeluaran">{x.category}</Badge></td>
                      <td>{x.description}</td>
                      <td className="num">{rupiah(x.amount)}</td>
                      {canEdit && isDraft && (
                        <td>
                          <button type="button" className="btn btn-danger btn-sm" disabled={kg.busy} onClick={async () => say(await kg.removeRabItem(x.id), 'Item dihapus.')}>
                            Hapus
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={2}><strong>Total rencana</strong></td>
                    <td className="num"><strong>{rupiah(plannedTotal)}</strong></td>
                    {canEdit && isDraft && <td />}
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {canEdit && isDraft && (
            <form className="form-row" onSubmit={onAddRab} noValidate>
              <label className="field narrow">
                <span>Kategori</span>
                <select className="input" value={rabForm.category} onChange={(e) => setRabForm({ ...rabForm, category: e.target.value })}>
                  {RAB_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Keterangan</span>
                <input className="input" value={rabForm.description} onChange={(e) => setRabForm({ ...rabForm, description: e.target.value })} placeholder="Contoh: Hadiah lomba" />
              </label>
              <label className="field narrow">
                <span>Rencana (Rp)</span>
                <input className="input" type="number" min="1" inputMode="numeric" value={rabForm.amount} onChange={(e) => setRabForm({ ...rabForm, amount: e.target.value })} />
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={kg.busy}>+ Tambah Item</button>
            </form>
          )}

          <h4 className="kegiatan-sub">Rencana vs Realisasi</h4>
          {selected.status === 'draft' || selected.status === 'diajukan' ? (
            <p className="hint">Perbandingan realisasi muncul setelah RAB disetujui dan pengeluaran dikaitkan ke kegiatan ini.</p>
          ) : comparison.length === 0 ? (
            <Empty>Belum ada data.</Empty>
          ) : (
            <div className="table-wrap" role="region" aria-label="Rencana vs realisasi" tabIndex="0">
              <table className="table wide">
                <thead>
                  <tr>
                    <th>Kategori</th>
                    <th className="num">Rencana</th>
                    <th className="num">Realisasi</th>
                    <th className="num">Menunggu</th>
                    <th className="num">Sisa</th>
                    <th>Pemakaian</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.map((c) => {
                    const remaining = c.planned - c.realized
                    const over = c.realized > c.planned
                    const pct = c.planned > 0 ? Math.min(100, (c.realized / c.planned) * 100) : 100
                    return (
                      <tr key={c.category}>
                        <td>{c.category}{c.planned === 0 && <div className="sub">Tidak ada di RAB</div>}</td>
                        <td className="num">{rupiah(c.planned)}</td>
                        <td className="num">{rupiah(c.realized)}</td>
                        <td className="num">{c.pending > 0 ? rupiah(c.pending) : '-'}</td>
                        <td className={`num${over ? ' neg' : ''}`}>{over ? `-${rupiah(c.realized - c.planned)}` : rupiah(remaining)}</td>
                        <td>
                          <div className={`budget-bar${over || c.planned === 0 ? ' over' : ''}`} role="img" aria-label={over ? 'Melebihi anggaran' : `${Math.round(pct)}% terpakai`}>
                            <span style={{ width: `${pct}%` }} />
                          </div>
                          {over && <div className="sub budget-over">Melebihi RAB</div>}
                        </td>
                      </tr>
                    )
                  })}
                  <tr>
                    <td><strong>Total</strong></td>
                    <td className="num"><strong>{rupiah(plannedTotal)}</strong></td>
                    <td className="num"><strong>{rupiah(realizedTotal)}</strong></td>
                    <td className="num">{pendingTotal > 0 ? rupiah(pendingTotal) : '-'}</td>
                    <td className={`num${realizedTotal > plannedTotal ? ' neg' : ''}`}>
                      <strong>{rupiah(plannedTotal - realizedTotal)}</strong>
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <h4 className="kegiatan-sub">Kepanitiaan</h4>
          {linkedCommittee ? (
            <>
              <p className="hint">Susunan panitia ditampilkan langsung dari data kepanitiaan kegiatan ini.</p>
              {linkedCommittee.length === 0 ? (
                <Empty>Belum ada susunan panitia untuk kegiatan ini.</Empty>
              ) : (
                <div className="table-wrap" role="region" aria-label="Kepanitiaan" tabIndex="0">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Jabatan</th>
                        <th>Nama</th>
                        <th>Divisi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linkedCommittee.map((person) => (
                        <tr key={person.id}>
                          <td>{person.position}</td>
                          <td>{person.person_name}</td>
                          <td>{person.division || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : team.length === 0 ? (
            <Empty>Belum ada panitia.</Empty>
          ) : (
            <div className="table-wrap" role="region" aria-label="Kepanitiaan" tabIndex="0">
              <table className="table">
                <thead>
                  <tr>
                    <th>Jabatan</th>
                    <th>Nama</th>
                    {staff && !locked && <th />}
                  </tr>
                </thead>
                <tbody>
                  {team.map((p) => (
                    <tr key={p.id}>
                      <td>{p.jabatan}</td>
                      <td>{p.memberId ? memberName(p.memberId) : p.namaManual}</td>
                      {staff && !locked && !linkedCommittee && (
                        <td>
                          <button type="button" className="btn btn-danger btn-sm" disabled={kg.busy} onClick={async () => say(await kg.removePanitia(p.id), 'Panitia dihapus.')}>
                            Hapus
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {staff && !locked && (
            <>
              <form className="form-row" onSubmit={onAddPanitia} noValidate>
                <label className="field narrow">
                  <span>Jabatan</span>
                  <input className="input" value={panitiaForm.jabatan} onChange={(e) => setPanitiaForm({ ...panitiaForm, jabatan: e.target.value })} placeholder="Contoh: Ketua panitia" />
                </label>
                <label className="field">
                  <span>Anggota</span>
                  <select className="input" value={panitiaForm.memberId} onChange={(e) => setPanitiaForm({ ...panitiaForm, memberId: e.target.value })}>
                    <option value="">Bukan anggota (isi nama manual)</option>
                    {activeMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </label>
                {!panitiaForm.memberId && (
                  <label className="field">
                    <span>Nama manual</span>
                    <input className="input" value={panitiaForm.namaManual} onChange={(e) => setPanitiaForm({ ...panitiaForm, namaManual: e.target.value })} />
                  </label>
                )}
                <button type="submit" className="btn btn-primary btn-sm" disabled={kg.busy}>+ Tambah</button>
              </form>

              <div className="actions kegiatan-actions">
                <button type="button" className="btn btn-ghost btn-sm" disabled={kg.busy} onClick={onUseCore}>
                  Isi dari struktur inti
                </button>
                <select className="input input-sm" aria-label="Salin panitia dari kegiatan" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                  <option value="">Salin panitia dari kegiatan lain...</option>
                  {visible.filter((k) => k.id !== selected.id).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
                <button type="button" className="btn btn-ghost btn-sm" disabled={kg.busy || !copyFrom} onClick={onCopyTeam}>
                  Salin
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </>
  )
}

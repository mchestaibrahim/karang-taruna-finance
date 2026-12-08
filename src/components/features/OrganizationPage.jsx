import { useEffect, useState } from 'react'
import { Empty, FormError } from '../ui'
import { OrganizationChart } from './OrganizationChart'

function localToday() {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 10)
}

function officerDraft(officer, activePeriod) {
  return officer
    ? {
        member_id: officer.member_id || '',
        person_name: officer.person_name || '',
        position_title: officer.position_title || '',
        division: officer.division || '',
        term: officer.term || '',
        starts_on: officer.starts_on || localToday(),
        ends_on: officer.ends_on || '',
        notes: officer.notes || '',
      }
    : {
        member_id: '',
        person_name: '',
        position_title: '',
        division: '',
        term: activePeriod || '',
        starts_on: localToday(),
        ends_on: '',
        notes: '',
      }
}

function personInitials(name) {
      return name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('')
}

function PersonAvatar({ name, src, large = false }) {
      const [failedSrc, setFailedSrc] = useState('')
      return (
        <span className={`organization-avatar${large ? ' organization-avatar-large' : ''}`} aria-hidden="true">
          <span>{personInitials(name)}</span>
          {src && failedSrc !== src && <img src={src} alt="" onError={() => setFailedSrc(src)} />}
        </span>
      )
}

export function OrganizationPage({ data }) {
  const {
    profile,
    officers,
    members,
    loading,
    saving,
    error,
    toast,
    setError,
    canManageOrganization,
    canEditMembers,
    getLogoUrl,
    getMemberAvatarUrl,
    saveProfile,
    saveOfficer,
    endOfficerTerm,
    saveMemberAvatar,
  } = data
  const [profileDraft, setProfileDraft] = useState({})
  const [logoFile, setLogoFile] = useState(null)
  const [officerForm, setOfficerForm] = useState(null)
  const [editingOfficerId, setEditingOfficerId] = useState(null)
  const [endDates, setEndDates] = useState({})
  const [avatarOverrides, setAvatarOverrides] = useState({})
  const [selectedOfficer, setSelectedOfficer] = useState(null)
  const today = localToday()
  const canManage = canManageOrganization && !loading && !error

  useEffect(() => {
    // Keep the editable draft in sync when the persisted profile arrives from Supabase.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProfileDraft({
      organization_name: profile?.organization_name || '',
      area: profile?.area || '',
      founded_year: profile?.founded_year || '',
      active_period: profile?.active_period || '',
      vision: profile?.vision || '',
      mission: profile?.mission || '',
      contact: profile?.contact || '',
      additional_info: profile?.additional_info || '',
    })
  }, [profile])

  useEffect(() => {
    // Seed a new officer form from the active term after profile data loads.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOfficerForm(officerDraft(null, profile?.active_period))
  }, [profile?.active_period])

  useEffect(() => {
    if (!selectedOfficer) return undefined
    const onKeyDown = (event) => event.key === 'Escape' && setSelectedOfficer(null)
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedOfficer])

  const activeOfficers = officers.filter((officer) => officer.starts_on <= today && (!officer.ends_on || officer.ends_on >= today))
  const upcomingOfficers = officers.filter((officer) => officer.starts_on > today)
  const pastOfficers = officers.filter((officer) => officer.ends_on && officer.ends_on < today)
  const availableMembers = members.filter((member) => member.active !== false)
  const selectedFormMember = availableMembers.find((member) => String(member.id) === String(officerForm?.member_id))

  function memberAvatarPath(member) {
    if (!member) return null
    return avatarOverrides[member.id] !== undefined ? avatarOverrides[member.id] : member.avatar_path
  }

  function updateProfile(field, value) {
    setProfileDraft((current) => ({ ...current, [field]: value }))
  }

  function updateOfficer(field, value) {
    setOfficerForm((current) => ({ ...current, [field]: value }))
  }

  function setOfficerMember(memberId) {
    const member = availableMembers.find((item) => String(item.id) === memberId)
    setOfficerForm((current) => ({
      ...current,
      member_id: memberId,
      person_name: member ? member.name : current.person_name,
    }))
  }

  async function submitProfile(event) {
    event.preventDefault()
    if (await saveProfile(profileDraft, logoFile)) setLogoFile(null)
  }

  async function submitOfficer(event) {
    event.preventDefault()
    if (await saveOfficer(officerForm, editingOfficerId)) {
      setEditingOfficerId(null)
      setOfficerForm(officerDraft(null, profile?.active_period))
    }
  }

  function editOfficer(officer) {
    setError('')
    setEditingOfficerId(officer.id)
    setOfficerForm(officerDraft(officer, profile?.active_period))
  }

  function cancelOfficerEdit() {
    setEditingOfficerId(null)
    setError('')
    setOfficerForm(officerDraft(null, profile?.active_period))
  }

  async function changeMemberAvatar(member, file, previousPath) {
    const updated = await saveMemberAvatar(member.id, file, previousPath)
    if (updated) {
      setAvatarOverrides((current) => ({ ...current, [member.id]: updated.avatar_path }))
    }
  }

  function renderOfficerCard(officer, mode = 'active') {
    const member = members.find((item) => item.id === officer.member_id)
    const avatarPath = memberAvatarPath(member)
    const avatarUrl = getMemberAvatarUrl(avatarPath)
    const dateLabel = mode === 'upcoming'
      ? `Mulai ${officer.starts_on}`
      : mode === 'past'
        ? `${officer.starts_on} — ${officer.ends_on}`
        : `Sejak ${officer.starts_on}${officer.ends_on ? ` · Selesai ${officer.ends_on}` : ''}`
    return (
      <article className={`organization-person-card${mode === 'past' ? ' organization-person-past' : ''}`} key={officer.id}>
        <button type="button" className="organization-person-summary" onClick={() => setSelectedOfficer(officer)}>
          <div className="organization-person-heading">
            <PersonAvatar name={officer.person_name} src={avatarUrl} />
            <span className="organization-person-title">
              <strong>{officer.person_name}</strong>
              <span>{officer.position_title}</span>
              <span className="organization-person-hint">Lihat profil lengkap</span>
            </span>
          </div>
          <span className="organization-person-meta">
            {officer.division && <span>{officer.division}</span>}
            <span>Periode {officer.term}</span>
          </span>
          <span className="organization-person-peek">
            <span>{dateLabel}</span>
            {officer.notes && <span>{officer.notes}</span>}
          </span>
        </button>

        {(canManage || (canEditMembers && member)) && (
          <div className="actions organization-card-actions">
            {canManage && (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => editOfficer(officer)}>
                  {mode === 'past' ? 'Edit riwayat' : 'Edit'}
                </button>
                {mode === 'active' && !officer.ends_on && (
                  <>
                    <input
                      className="input input-sm organization-end-date"
                      type="date"
                      aria-label={`Tanggal akhir jabatan ${officer.person_name}`}
                      min={officer.starts_on}
                      value={endDates[officer.id] || today}
                      onChange={(event) => setEndDates((current) => ({ ...current, [officer.id]: event.target.value }))}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={saving}
                      onClick={() => endOfficerTerm(officer.id, endDates[officer.id] || today)}
                    >
                      Akhiri masa jabatan
                    </button>
                  </>
                )}
              </>
            )}
            {canEditMembers && member && (
              <>
                <label className="btn btn-ghost btn-sm organization-avatar-upload">
                  {avatarPath ? 'Ganti foto' : 'Tambah foto'}
                  <input
                    className="organization-avatar-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label={`Pilih foto ${member.name}`}
                    disabled={saving}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) changeMemberAvatar(member, file, avatarPath)
                      event.target.value = ''
                    }}
                  />
                </label>
                {avatarPath && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={saving}
                    onClick={() => changeMemberAvatar(member, null, avatarPath)}
                  >
                    Hapus foto
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </article>
    )
  }

  return (
    <div className="organization-page">
      {toast && <div className="organization-toast" role="status">{toast}</div>}
      {loading && <p className="banner banner-info">Memuat profil dan struktur organisasi...</p>}
      <FormError message={error} />

      <section className="box organization-profile">
        <div className="section-head">
          <div>
            <h3>Profil Organisasi</h3>
            <p className="hint">Informasi dasar organisasi untuk ditampilkan di aplikasi dan laporan resmi.</p>
          </div>
          {!canManageOrganization && <span className="sub">Akses lihat saja</span>}
        </div>

        {profile?.logo_path && (
          <div className="organization-identity">
            <img className="organization-logo" src={getLogoUrl()} alt={`Logo ${profile.organization_name}`} />
            <div>
              <h2>{profile.organization_name}</h2>
              <p>{[profile.area, profile.active_period].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
        )}

        {canManage ? (
          <form className="form-grid organization-profile-form" onSubmit={submitProfile}>
            <label className="field">
              <span>Nama organisasi *</span>
              <input className="input" required maxLength={200} value={profileDraft.organization_name || ''} onChange={(event) => updateProfile('organization_name', event.target.value)} />
            </label>
            <label className="field">
              <span>Alamat / wilayah</span>
              <input className="input" maxLength={300} value={profileDraft.area || ''} onChange={(event) => updateProfile('area', event.target.value)} />
            </label>
            <label className="field">
              <span>Tahun berdiri</span>
              <input className="input" type="number" min="1800" max="2200" value={profileDraft.founded_year || ''} onChange={(event) => updateProfile('founded_year', event.target.value)} />
            </label>
            <label className="field">
              <span>Periode kepengurusan aktif</span>
              <input className="input" maxLength={100} placeholder="Contoh: 2025–2028" value={profileDraft.active_period || ''} onChange={(event) => updateProfile('active_period', event.target.value)} />
            </label>
            <label className="field span-2">
              <span>Logo organisasi · JPG, PNG, atau WebP · Maksimal 2 MB</span>
              <input className="input organization-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setLogoFile(event.target.files?.[0] || null)} />
            </label>
            <label className="field span-2">
              <span>Visi</span>
              <textarea className="input textarea" rows={3} maxLength={3000} value={profileDraft.vision || ''} onChange={(event) => updateProfile('vision', event.target.value)} />
            </label>
            <label className="field span-2">
              <span>Misi</span>
              <textarea className="input textarea" rows={4} maxLength={5000} value={profileDraft.mission || ''} onChange={(event) => updateProfile('mission', event.target.value)} />
            </label>
            <label className="field">
              <span>Kontak organisasi</span>
              <input className="input" maxLength={300} placeholder="Telepon, email, atau media sosial" value={profileDraft.contact || ''} onChange={(event) => updateProfile('contact', event.target.value)} />
            </label>
            <label className="field">
              <span>Informasi tambahan</span>
              <input className="input" maxLength={500} value={profileDraft.additional_info || ''} onChange={(event) => updateProfile('additional_info', event.target.value)} />
            </label>
            <div className="organization-form-actions">
              <span className="sub">{logoFile ? `Logo dipilih: ${logoFile.name}` : 'Perubahan disimpan ke profil Supabase.'}</span>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan profil'}</button>
            </div>
          </form>
        ) : profile ? (
          <div className="organization-profile-details">
            {!profile.logo_path && <h2>{profile.organization_name}</h2>}
            <dl className="organization-details-grid">
              {[
                ['Wilayah', profile.area],
                ['Tahun berdiri', profile.founded_year],
                ['Periode aktif', profile.active_period],
                ['Kontak', profile.contact],
                ['Visi', profile.vision],
                ['Misi', profile.mission],
                ['Informasi tambahan', profile.additional_info],
              ].filter(([, value]) => value).map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          </div>
        ) : !error && !loading ? (
          <Empty>Profil organisasi belum diisi.</Empty>
        ) : null}
      </section>

      <section className="box section-gap organization-structure">
        <div className="section-head">
          <div>
            <h3>Struktur Organisasi</h3>
            <p className="hint">Jabatan, bidang, dan periode dibuat fleksibel; pengurus yang selesai masa baktinya tetap tersimpan.</p>
          </div>
          <span className="sub">{activeOfficers.length} pengurus aktif</span>
        </div>

        {activeOfficers.length > 0 && (
          <OrganizationChart officers={activeOfficers} onSelect={setSelectedOfficer} />
        )}

        {canManage && officerForm && (
          <form className="form-grid organization-officer-form" onSubmit={submitOfficer}>
            <label className="field">
              <span>Nama dari daftar anggota</span>
              <select className="input" value={officerForm.member_id} onChange={(event) => setOfficerMember(event.target.value)}>
                <option value="">Isi nama secara manual</option>
                {availableMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
              </select>
            </label>
            {canEditMembers && selectedFormMember && (
              <div className="organization-member-avatar-control">
                <PersonAvatar
                  name={selectedFormMember.name}
                  src={getMemberAvatarUrl(memberAvatarPath(selectedFormMember))}
                />
                <div>
                  <strong>Foto profil anggota</strong>
                  <p className="sub">Foto disimpan pada data anggota yang dipilih.</p>
                  <div className="actions">
                    <label className="btn btn-ghost btn-sm organization-avatar-upload">
                      {memberAvatarPath(selectedFormMember) ? 'Ganti foto' : 'Tambah foto'}
                      <input
                        className="organization-avatar-file-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        aria-label={`Pilih foto ${selectedFormMember.name}`}
                        disabled={saving}
                        onChange={(event) => {
                          const file = event.target.files?.[0]
                          if (file) changeMemberAvatar(selectedFormMember, file, memberAvatarPath(selectedFormMember))
                          event.target.value = ''
                        }}
                      />
                    </label>
                    {memberAvatarPath(selectedFormMember) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={saving}
                        onClick={() => changeMemberAvatar(selectedFormMember, null, memberAvatarPath(selectedFormMember))}
                      >
                        Hapus foto
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
            <label className="field">
              <span>Nama pengurus *</span>
              <input className="input" required maxLength={200} value={officerForm.person_name} onChange={(event) => updateOfficer('person_name', event.target.value)} />
            </label>
            <label className="field">
              <span>Jabatan *</span>
              <input className="input" required maxLength={150} placeholder="Tulis jabatan yang sesuai" value={officerForm.position_title} onChange={(event) => updateOfficer('position_title', event.target.value)} />
            </label>
            <label className="field">
              <span>Divisi / bidang</span>
              <input className="input" maxLength={150} placeholder="Opsional" value={officerForm.division} onChange={(event) => updateOfficer('division', event.target.value)} />
            </label>
            <label className="field">
              <span>Periode kepengurusan *</span>
              <input className="input" required maxLength={100} placeholder="Contoh: 2025–2028" value={officerForm.term} onChange={(event) => updateOfficer('term', event.target.value)} />
            </label>
            <label className="field">
              <span>Mulai menjabat *</span>
              <input className="input" required type="date" value={officerForm.starts_on} onChange={(event) => updateOfficer('starts_on', event.target.value)} />
            </label>
            {editingOfficerId && (
              <label className="field">
                <span>Selesai menjabat</span>
                <input className="input" type="date" min={officerForm.starts_on} value={officerForm.ends_on} onChange={(event) => updateOfficer('ends_on', event.target.value)} />
              </label>
            )}
            <label className="field span-2">
              <span>Keterangan tambahan</span>
              <textarea className="input textarea" rows={2} maxLength={1000} value={officerForm.notes} onChange={(event) => updateOfficer('notes', event.target.value)} />
            </label>
            <div className="organization-form-actions">
              {editingOfficerId && <button type="button" className="btn btn-ghost" onClick={cancelOfficerEdit}>Batal edit</button>}
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Menyimpan...' : editingOfficerId ? 'Simpan perubahan' : 'Tambah pengurus'}</button>
            </div>
          </form>
        )}

        {activeOfficers.length === 0 ? (!error && !loading ? <Empty>Belum ada data pengurus aktif.</Empty> : null) : (
          <div className="organization-officer-grid">
            {activeOfficers.map((officer) => renderOfficerCard(officer))}
          </div>
        )}

        {upcomingOfficers.length > 0 && (
          <div className="organization-upcoming">
            <h4>Segera menjabat · {upcomingOfficers.length}</h4>
            <div className="organization-officer-grid">
              {upcomingOfficers.map((officer) => renderOfficerCard(officer, 'upcoming'))}
            </div>
          </div>
        )}

        {pastOfficers.length > 0 && (
          <details className="organization-history">
            <summary>Riwayat kepengurusan sebelumnya · {pastOfficers.length}</summary>
            <div className="organization-officer-grid">
              {pastOfficers.map((officer) => renderOfficerCard(officer, 'past'))}
            </div>
          </details>
        )}
      </section>

      {selectedOfficer && (
        <div className="modal-backdrop organization-person-backdrop" onClick={() => setSelectedOfficer(null)}>
          <section
            className="box organization-person-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="organization-person-dialog-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button type="button" className="btn btn-ghost btn-sm organization-person-close" onClick={() => setSelectedOfficer(null)}>
              Tutup
            </button>
            <div className="organization-person-dialog-heading">
              <PersonAvatar
                name={selectedOfficer.person_name}
                large
                src={getMemberAvatarUrl(memberAvatarPath(members.find((item) => item.id === selectedOfficer.member_id)))}
              />
              <div>
                <p className="organization-person-dialog-role">{selectedOfficer.position_title}</p>
                <h3 id="organization-person-dialog-title">{selectedOfficer.person_name}</h3>
              </div>
            </div>
            <dl className="organization-person-details">
              <div><dt>Jabatan</dt><dd>{selectedOfficer.position_title}</dd></div>
              <div><dt>Divisi / bidang</dt><dd>{selectedOfficer.division || 'Belum ditentukan'}</dd></div>
              <div><dt>Periode kepengurusan</dt><dd>{selectedOfficer.term}</dd></div>
              <div><dt>Masa menjabat</dt><dd>{selectedOfficer.starts_on}{selectedOfficer.ends_on ? ` — ${selectedOfficer.ends_on}` : ' — Saat ini'}</dd></div>
              {selectedOfficer.notes && <div className="organization-person-detail-notes"><dt>Keterangan</dt><dd>{selectedOfficer.notes}</dd></div>}
            </dl>
          </section>
        </div>
      )}
    </div>
  )
}

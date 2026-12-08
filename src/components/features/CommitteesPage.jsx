import { useState } from 'react'
import { Empty, FormError } from '../ui'
import { OrganizationChart } from './OrganizationChart'

const POSITION_SUGGESTIONS = ['Ketua Pelaksana', 'Sekretaris', 'Bendahara', 'Koordinator Divisi', 'Anggota']

function activityDraft(activity = null) {
  return {
    title: activity?.title || '',
    activity_date: activity?.activity_date || '',
    location: activity?.location || '',
    description: activity?.description || '',
  }
}

function assignmentDraft(assignment = null, activityId = '') {
  return {
    activity_id: assignment?.activity_id || activityId,
    member_id: assignment?.member_id || '',
    person_name: assignment?.person_name || '',
    position: assignment?.position || '',
    division: assignment?.division || '',
    task: assignment?.task || '',
  }
}

export function CommitteesPage({ data }) {
  const {
    activities,
    committeeAssignments,
    members,
    loading,
    saving,
    error,
    toast,
    setError,
    canManageOrganization,
    saveActivity,
    archiveActivity,
    saveCommitteeAssignment,
    deleteCommitteeAssignment,
  } = data
  const [selectedActivityId, setSelectedActivityId] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [activityFormOpen, setActivityFormOpen] = useState(false)
  const [activityForm, setActivityForm] = useState(activityDraft())
  const [editingActivityId, setEditingActivityId] = useState(null)
  const [assignmentForm, setAssignmentForm] = useState(assignmentDraft())
  const [editingAssignmentId, setEditingAssignmentId] = useState(null)
  const canManage = canManageOrganization && !loading && !error

  const activeActivities = activities.filter((activity) => !activity.archived_at)
  const archivedActivities = activities.filter((activity) => activity.archived_at)
  const selectedActivity = activities.find((activity) => activity.id === selectedActivityId)
    || activeActivities[0]
    || (showArchived ? archivedActivities[0] : null)
  const selectedId = selectedActivity?.id || ''
  const visibleMembers = members.filter((member) => member.active !== false)
  const selectedAssignments = committeeAssignments
    .filter((assignment) => assignment.activity_id === selectedId)
    .sort((left, right) => left.position.localeCompare(right.position))

  function updateActivity(field, value) {
    setActivityForm((current) => ({ ...current, [field]: value }))
  }

  function updateAssignment(field, value) {
    setAssignmentForm((current) => ({ ...current, [field]: value }))
  }

  function setAssignmentMember(memberId) {
    const member = visibleMembers.find((item) => String(item.id) === memberId)
    setAssignmentForm((current) => ({
      ...current,
      member_id: memberId,
      person_name: member ? member.name : current.person_name,
    }))
  }

  async function submitActivity(event) {
    event.preventDefault()
    const savedActivity = await saveActivity(activityForm, editingActivityId)
    if (!savedActivity) return
    setSelectedActivityId(savedActivity.id)
    setActivityForm(activityDraft())
    setEditingActivityId(null)
    setActivityFormOpen(false)
  }

  function editActivity(activity) {
    setError('')
    setSelectedActivityId(activity.id)
    setEditingActivityId(activity.id)
    setActivityForm(activityDraft(activity))
    setActivityFormOpen(true)
  }

  function cancelActivityEdit() {
    setEditingActivityId(null)
    setActivityForm(activityDraft())
    setActivityFormOpen(false)
    setError('')
  }

  async function submitAssignment(event) {
    event.preventDefault()
    const saved = await saveCommitteeAssignment({
      ...assignmentForm,
      activity_id: assignmentForm.activity_id || selectedId,
    }, editingAssignmentId)
    if (saved) {
      setEditingAssignmentId(null)
      setAssignmentForm(assignmentDraft(null, selectedId))
    }
  }

  function editAssignment(assignment) {
    setError('')
    setEditingAssignmentId(assignment.id)
    setAssignmentForm(assignmentDraft(assignment, selectedId))
  }

  function cancelAssignmentEdit() {
    setEditingAssignmentId(null)
    setAssignmentForm(assignmentDraft(null, selectedId))
    setError('')
  }

  async function confirmArchive(activity) {
    if (!window.confirm(`Arsipkan kegiatan "${activity.title}"? Susunan panitia tetap tersimpan dan dapat dilihat kembali.`)) return
    if (await archiveActivity(activity.id)) {
      setShowArchived(true)
    }
  }

  async function confirmDeleteAssignment(assignment) {
    if (!window.confirm(`Hapus ${assignment.position} · ${assignment.person_name} dari susunan panitia?`)) return
    await deleteCommitteeAssignment(assignment.id)
  }

  return (
    <div className="organization-page">
      {toast && <div className="organization-toast" role="status">{toast}</div>}
      {loading && <p className="banner banner-info">Memuat kegiatan dan susunan panitia...</p>}
      <FormError message={error} />

      <section className="box committee-activity-section">
        <div className="section-head">
          <div>
            <h3>Kepanitiaan Kegiatan</h3>
            <p className="hint">Pilih kegiatan untuk melihat dan mengelola susunan panitianya.</p>
          </div>
          {activities.length > 0 && <span className="sub">{activeActivities.length} kegiatan aktif</span>}
        </div>

        {canManage && (
          <details className="organization-activity-editor" open={activityFormOpen} onToggle={(event) => {
            if (!event.currentTarget.open && !editingActivityId) setActivityForm(activityDraft())
          }}>
            <summary onClick={(event) => {
              if (!activityFormOpen) {
                event.preventDefault()
                setActivityFormOpen(true)
              }
            }}>{editingActivityId ? 'Edit kegiatan' : 'Tambah kegiatan'}</summary>
            <form className="form-grid" onSubmit={submitActivity}>
              <label className="field">
                <span>Nama kegiatan *</span>
                <input className="input" required maxLength={200} value={activityForm.title} onChange={(event) => updateActivity('title', event.target.value)} />
              </label>
              <label className="field">
                <span>Tanggal kegiatan</span>
                <input className="input" type="date" value={activityForm.activity_date} onChange={(event) => updateActivity('activity_date', event.target.value)} />
              </label>
              <label className="field">
                <span>Lokasi</span>
                <input className="input" maxLength={300} value={activityForm.location} onChange={(event) => updateActivity('location', event.target.value)} />
              </label>
              <label className="field">
                <span>Informasi kegiatan</span>
                <input className="input" maxLength={1000} value={activityForm.description} onChange={(event) => updateActivity('description', event.target.value)} />
              </label>
              <div className="organization-form-actions">
                {editingActivityId && <button type="button" className="btn btn-ghost" onClick={cancelActivityEdit}>Batal edit</button>}
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Menyimpan...' : editingActivityId ? 'Simpan kegiatan' : 'Tambah kegiatan'}</button>
              </div>
            </form>
          </details>
        )}

        {activities.length === 0 ? (!error && !loading ? (
          <Empty>{canManageOrganization ? 'Belum ada data kegiatan. Tambahkan kegiatan untuk mulai menyusun panitia.' : 'Belum ada kegiatan atau susunan panitia.'}</Empty>
        ) : null
        ) : (
          <div className="committee-activity-picker">
            <label className="field">
              <span>Kegiatan</span>
              <select className="input" value={selectedId} onChange={(event) => {
                setSelectedActivityId(event.target.value)
                setAssignmentForm(assignmentDraft(null, event.target.value))
                setEditingAssignmentId(null)
              }}>
                {activeActivities.length > 0 && (
                  <optgroup label="Kegiatan aktif">
                    {activeActivities.map((activity) => <option key={activity.id} value={activity.id}>{activity.title}{activity.activity_date ? ` · ${activity.activity_date}` : ''}</option>)}
                  </optgroup>
                )}
                {showArchived && archivedActivities.length > 0 && (
                  <optgroup label="Arsip kegiatan">
                    {archivedActivities.map((activity) => <option key={activity.id} value={activity.id}>{activity.title}{activity.activity_date ? ` · ${activity.activity_date}` : ''}</option>)}
                  </optgroup>
                )}
              </select>
            </label>
            {canManage && selectedActivity && !selectedActivity.archived_at && (
              <div className="actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => editActivity(selectedActivity)}>Edit kegiatan</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={() => confirmArchive(selectedActivity)}>Arsipkan kegiatan</button>
              </div>
            )}
            {archivedActivities.length > 0 && (
              <label className="committee-archive-toggle">
                <input type="checkbox" checked={showArchived} onChange={(event) => {
                  setShowArchived(event.target.checked)
                  if (event.target.checked && !activeActivities.length) setSelectedActivityId(archivedActivities[0].id)
                  if (!event.target.checked && archivedActivities.some((activity) => activity.id === selectedId)) {
                    setSelectedActivityId(activeActivities[0]?.id || '')
                  }
                }} />
                Tampilkan arsip ({archivedActivities.length})
              </label>
            )}
          </div>
        )}
        {selectedActivity && (
          <div className="committee-event-summary">
            {selectedActivity.archived_at && <span className="badge badge-muted">Diarsipkan</span>}
            {selectedActivity.activity_date && <span>{selectedActivity.activity_date}</span>}
            {selectedActivity.location && <span>{selectedActivity.location}</span>}
            {selectedActivity.description && <span>{selectedActivity.description}</span>}
          </div>
        )}
      </section>

      {canManage && selectedActivity && !selectedActivity.archived_at && (
        <section className="box section-gap committee-assignment-form">
          <div className="section-head">
            <div>
              <h3>{editingAssignmentId ? 'Edit susunan panitia' : 'Tambah susunan panitia'}</h3>
              <p className="hint">Jabatan, divisi, dan tugas dapat disesuaikan untuk setiap kegiatan.</p>
            </div>
          </div>
          <form className="form-grid" onSubmit={submitAssignment}>
            <label className="field">
              <span>Nama dari daftar anggota</span>
              <select className="input" value={assignmentForm.member_id} onChange={(event) => setAssignmentMember(event.target.value)}>
                <option value="">Isi nama secara manual</option>
                {visibleMembers.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Nama panitia *</span>
              <input className="input" required maxLength={200} value={assignmentForm.person_name} onChange={(event) => updateAssignment('person_name', event.target.value)} />
            </label>
            <label className="field">
              <span>Jabatan / peran *</span>
              <input className="input" required maxLength={150} list="committee-position-suggestions" placeholder="Contoh: Koordinator Divisi" value={assignmentForm.position} onChange={(event) => updateAssignment('position', event.target.value)} />
              <datalist id="committee-position-suggestions">{POSITION_SUGGESTIONS.map((position) => <option key={position} value={position} />)}</datalist>
            </label>
            <label className="field">
              <span>Divisi / bidang</span>
              <input className="input" maxLength={150} placeholder="Contoh: Acara, Konsumsi, Humas" value={assignmentForm.division} onChange={(event) => updateAssignment('division', event.target.value)} />
            </label>
            <label className="field span-2">
              <span>Tugas</span>
              <textarea className="input textarea" rows={2} maxLength={1000} value={assignmentForm.task} onChange={(event) => updateAssignment('task', event.target.value)} />
            </label>
            <div className="organization-form-actions">
              {editingAssignmentId && <button type="button" className="btn btn-ghost" onClick={cancelAssignmentEdit}>Batal edit</button>}
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Menyimpan...' : editingAssignmentId ? 'Simpan perubahan' : 'Tambah panitia'}</button>
            </div>
          </form>
        </section>
      )}

      {selectedActivity && (
        <section className="box section-gap committee-roster">
          <div className="section-head">
            <div>
              <h3>Susunan Panitia</h3>
              <p className="hint">{selectedActivity.title}</p>
            </div>
            <span className="sub">{selectedAssignments.length} orang</span>
          </div>
          {selectedAssignments.length > 0 && (
            <OrganizationChart
              officers={selectedAssignments.map((assignment) => ({
                id: assignment.id,
                person_name: assignment.person_name,
                position_title: assignment.position,
                division: assignment.division,
              }))}
            />
          )}
          {selectedAssignments.length === 0 ? (!error && !loading ? <Empty>Belum ada susunan panitia untuk kegiatan ini.</Empty> : null) : (
            <div className="committee-roster-grid">
              {selectedAssignments.map((assignment) => (
                <article className="committee-person-card" key={assignment.id}>
                  <div className="committee-person-title">
                    <span className="committee-position">{assignment.position}</span>
                    <h4>{assignment.person_name}</h4>
                  </div>
                  {assignment.division && <p className="committee-division">{assignment.division}</p>}
                  {assignment.task && <p className="committee-task">{assignment.task}</p>}
                  {canManage && !selectedActivity.archived_at && (
                    <div className="actions">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => editAssignment(assignment)}>Edit</button>
                      <button type="button" className="btn btn-danger btn-sm" disabled={saving} onClick={() => confirmDeleteAssignment(assignment)}>Hapus</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}

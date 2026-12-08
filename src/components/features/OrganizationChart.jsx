// Bagan struktur organisasi: tampilan hierarkis atas-ke-bawah.
// Membaca daftar officer yang sama dengan grid kartu, lalu mengelompokkannya
// menjadi Pengurus Inti (tanpa divisi) dan beberapa Divisi (berdasarkan field `division`).

function initials(name) {
  return (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

// Urutan prioritas jabatan inti supaya Ketua selalu di atas, lalu wakil, sekretaris, bendahara.
function corePriority(title = '') {
  const t = title.toLowerCase()
  if (t.includes('ketua') && t.includes('wakil')) return 1
  if (t.includes('ketua')) return 0
  if (t.includes('sekretaris')) return 2
  if (t.includes('bendahara')) return 3
  return 4
}

// Urutan jabatan di dalam satu divisi: ketua divisi, wakil, baru anggota.
function divisionPriority(title = '') {
  const t = title.toLowerCase()
  if (t.includes('ketua')) return 0
  if (t.includes('wakil')) return 1
  return 2
}

function ChartNode({ officer, onSelect, variant = 'core' }) {
  return (
    <button type="button" className={`org-chart-node org-chart-node-${variant}`} onClick={() => onSelect?.(officer)}>
      <span className="org-chart-avatar" aria-hidden="true">{initials(officer.person_name)}</span>
      <span className="org-chart-node-body">
        <span className="org-chart-role">{officer.position_title}</span>
        <span className="org-chart-name">{officer.person_name}</span>
      </span>
    </button>
  )
}

export function OrganizationChart({ officers, onSelect }) {
  if (!officers || officers.length === 0) return null

  const core = officers
    .filter((officer) => !officer.division)
    .sort((a, b) => corePriority(a.position_title) - corePriority(b.position_title))

  // Kelompokkan officer ber-divisi, menjaga urutan kemunculan divisi pertama kali.
  const divisionOrder = []
  const divisionMap = new Map()
  officers
    .filter((officer) => officer.division)
    .forEach((officer) => {
      if (!divisionMap.has(officer.division)) {
        divisionMap.set(officer.division, [])
        divisionOrder.push(officer.division)
      }
      divisionMap.get(officer.division).push(officer)
    })
  divisionOrder.forEach((name) => {
    divisionMap.get(name).sort((a, b) => divisionPriority(a.position_title) - divisionPriority(b.position_title))
  })

  return (
    <div className="org-chart" role="group" aria-label="Bagan struktur organisasi">
      {core.length > 0 && (
        <div className="org-chart-core">
          {core.map((officer, index) => (
            <div className="org-chart-core-row" key={officer.id}>
              <ChartNode officer={officer} onSelect={onSelect} />
              {index < core.length - 1 && <span className="org-chart-connector" aria-hidden="true" />}
            </div>
          ))}
        </div>
      )}

      {divisionOrder.length > 0 && (
        <>
          {core.length > 0 && <span className="org-chart-trunk" aria-hidden="true" />}
          <div className="org-chart-divisions">
            {divisionOrder.map((name) => {
              const people = divisionMap.get(name)
              const lead = people.filter((p) => divisionPriority(p.position_title) < 2)
              const members = people.filter((p) => divisionPriority(p.position_title) === 2)
              return (
                <section className="org-chart-division" key={name}>
                  <h4 className="org-chart-division-title">{name}</h4>
                  <div className="org-chart-division-body">
                    {lead.map((officer) => (
                      <ChartNode key={officer.id} officer={officer} onSelect={onSelect} variant="division-lead" />
                    ))}
                    {members.length > 0 && (
                      <ul className="org-chart-members">
                        {members.map((officer) => (
                          <li key={officer.id}>
                            <button type="button" className="org-chart-member" onClick={() => onSelect?.(officer)}>
                              <span className="org-chart-avatar org-chart-avatar-sm" aria-hidden="true">{initials(officer.person_name)}</span>
                              <span>{officer.person_name}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

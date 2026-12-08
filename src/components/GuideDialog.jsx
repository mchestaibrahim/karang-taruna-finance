import { useEffect, useState } from 'react'

export function GuideDialog({ role, onClose }) {
  const [step, setStep] = useState(0)
  const isMember = role === 'member'
  const roleLabel = isMember
    ? 'Akunmu berperan sebagai Member: kamu bisa melihat data keuangan dan mengirim Laporan Kesalahan bila ada yang janggal. Pencatatan dan persetujuan dilakukan oleh Bendahara dan Pengurus.'
    : 'Setiap pengguna punya akses sesuai perannya. Bendahara mencatat pemasukan & pengeluaran, Pengurus meninjau dan menyetujui pengeluaran. Jadi setiap uang keluar selalu ada yang menyetujui.'

  // Tur dibuat lebih informatif: menjelaskan tiap fitur/halaman "ini apa, buat apa".
  const steps = [
    [
      'Selamat datang di Karang Taruna Finance',
      'Ini aplikasi untuk mencatat dan memantau seluruh keuangan Karang Taruna di satu tempat: dari pemasukan, danusan, cicilan, sampai pengeluaran — lengkap dengan bukti dan laporan. Panduan singkat ini mengenalkan tiap menunya.',
    ],
    [
      'Dashboard',
      'Halaman ringkasan. Di sini kamu lihat saldo bersih, total pemasukan dan pengeluaran, grafik keuangan dari waktu ke waktu, kategori pengeluaran terbesar, transaksi terakhir, dan status anggota (siapa yang sudah/belum lunas). Cukup lihat Dashboard untuk tahu kondisi kas secara cepat.',
    ],
    [
      'Danusan',
      'Mencatat penjualan danusan (risol, dimsum, cheeseroll, dll). Kamu pilih anggota lalu isi jumlah tiap produk — aplikasi otomatis menghitung total penjualan, "bati" (keuntungan), dan bagian untuk vendor. Hasilnya langsung masuk ke catatan keuangan anggota tersebut.',
    ],
    [
      'Nyicil',
      'Mengelola iuran/cicilan tiap anggota menuju target (contoh Rp200.000). Tercatat sudah bayar berapa, sisa berapa, dan progres-nya berapa persen. Status "Lunas" atau "Belum lunas" muncul otomatis.',
    ],
    [
      'Pemasukan Lainnya',
      'Mencatat uang masuk yang bukan dari danusan atau cicilan — misalnya donasi, sumbangan, atau hasil kegiatan lain. Semua pemasukan tambahan dicatat di sini agar saldo tetap akurat.',
    ],
    [
      'Pengeluaran & Persetujuan',
      'Mencatat setiap uang keluar beserta notanya (bisa difoto, bahkan dibaca otomatis oleh AI). Setiap pengeluaran harus melewati persetujuan: statusnya Disetujui, Ditolak, atau Dibatalkan — supaya tidak ada uang keluar tanpa sepengetahuan Pengurus.',
    ],
    [
      'Transaksi & Anggota',
      'Transaksi menampilkan seluruh arus keluar-masuk uang dalam satu daftar. Anggota adalah data tiap orang: target iuran, rincian Nyicil/Danusan/Nyuci, progres, dan status lunas. Anggota tidak dihapus, hanya dinonaktifkan, supaya riwayatnya tetap utuh.',
    ],
    [
      'Laporan & Log',
      'Laporan Bulanan merangkum keuangan per bulan dan bisa diunduh. Laporan Kesalahan dipakai bila ada data yang janggal — nanti ditinjau Bendahara. Log Aktivitas mencatat siapa melakukan apa, sebagai jejak audit.',
    ],
    [
      'Laporkan kesalahan',
      'Kalau kamu menemukan angka atau data yang tidak sesuai, jangan diubah diam-diam — kirim lewat Laporan Kesalahan. Bendahara akan meninjau dan memperbaikinya, sehingga setiap perubahan tetap tercatat.',
    ],
    [
      'Peran & akses akunmu',
      roleLabel,
    ],
    [
      'Siap dipakai',
      'Panduan selesai. Kamu bisa membukanya lagi kapan saja lewat menu "Panduan" di sidebar. Selamat mengelola keuangan Karang Taruna!',
    ],
  ]

  const lastStep = steps.length - 1
  const [title, body] = steps[step]

  // Tutup dengan tombol Escape; panah kiri/kanan untuk navigasi langkah.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
      else if (event.key === 'ArrowRight') setStep((current) => Math.min(lastStep, current + 1))
      else if (event.key === 'ArrowLeft') setStep((current) => Math.max(0, current - 1))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, lastStep])

  return (
    <div className="modal-backdrop guide-backdrop" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <section className="box guide-dialog" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <div className="guide-progress" aria-label={`Langkah ${step + 1} dari ${steps.length}`}>
          {steps.map((_, index) => <span key={index} className={index <= step ? 'active' : ''} />)}
        </div>
        <p className="guide-kicker">PANDUAN · {String(step + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</p>
        <h2 id="guide-title">{title}</h2>
        <p className="guide-copy">{body}</p>
        <div className="guide-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Lewati</button>
          <div>
            <button type="button" className="btn btn-ghost" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0}>Sebelumnya</button>
            {step === lastStep
              ? <button type="button" className="btn btn-primary" onClick={onClose}>Selesai</button>
              : <button type="button" className="btn btn-primary" onClick={() => setStep((current) => current + 1)}>Lanjut</button>}
          </div>
        </div>
      </section>
    </div>
  )
}

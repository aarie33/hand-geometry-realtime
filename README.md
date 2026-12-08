# Handform

Demo browser untuk membaca tangan dengan MediaPipe dan menampilkan hologram garis Three.js di atas kamera.

## Jalankan

```bash
npm install
npm run dev
```

Buka alamat `localhost` yang ditampilkan Vite, lalu izinkan kamera. Kamera browser memerlukan `localhost` atau HTTPS. Model dan file WebAssembly sudah ada di `public/`, jadi inferensi berjalan di browser tanpa mengirim video ke server.

## Gesture

| Aksi | Cara |
| --- | --- |
| Pilih bentuk | Arahkan telunjuk ke ikon kanan, lalu jepit ibu jari dan telunjuk seperti klik. Mouse atau sentuhan juga bisa dipakai. |
| Zoom | Buka kedua tangan. Renggangkan untuk memperbesar, rapatkan untuk memperkecil. Tangan tertutup tidak mengubah ukuran. |
| Putar | Saat kedua tangan terbuka, putar garis antara kedua telapak. Bangun ikut berputar searah atau berlawanan jarum jam; sudut tetap saat pose dilepas. |
| Geser | Buka satu telapak di area kamera dan gerakkan pelan ke kiri atau kanan. Saat tepi bangun menyentuh zona 50 px dari sisi layar, bangun pecah dan hilang. |
| Swipe hapus | Mulai dari luar bangun, lalu sapu cepat satu telapak terbuka melewatinya. Bangun pecah dan hilang. |
| Hapus | Klik ikon X. |

Pilihan bentuk: kubus, bola, tabung, dan piramida segitiga. Deteksi telapak terbuka memakai landmark tangan 3D sehingga zoom, putar, geser, dan swipe tetap bisa digunakan saat telapak terlihat dari samping. Pencahayaan yang cukup membantu tracking.

Gesture bisa langsung disambung tanpa menunggu jeda. Saat jumlah tangan berubah, pembacaan pertama menjadi acuan gerakan baru; gangguan tracking yang sangat singkat tidak langsung mengulang acuan zoom dan putar.

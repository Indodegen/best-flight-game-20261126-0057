# ARUNIKA — Golden Hour Sorties

[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/Indodegen/best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/Indodegen/best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

Game terbang 3D orisinal untuk bounty [Make the best flight game](https://make.fun/bounty/best-flight-game-20261126-0057) di make.fun. Terbang di atas Kepulauan Arunika saat golden hour — lewati cincin, jatuhkan suplai di tengah badai malam, dan tangkap kawat penahan di kapal induk CVN-07. Pesawat: Su-35S Flanker-E (blended wing-body, twin tail, afterburner, bintang merah).

## 5 Sortie

1. **Cincin Arunika (golden hour)** — terbang melewati 8 cincin emas di atas pulau, lalu mendarat di RWY 09.
2. **Badai Kirana (badai malam + hujan)** — jatuhkan 3 paket suplai ke pos pegunungan di tengah hujan dan kilat, lalu pulang mendarat.
3. **Geladak Samudra (carrier landing)** — arrested landing di CVN-07 Arunika; debrief menampilkan grade (S/A/B/C), sink rate, centerline, fuel, hull, dan total skor.
4. **Senja Time Trial (dusk)** — 8 cincin secepat mungkin melawan waktu di senja.
5. **Badai Geladak (badai malam)** — mendarat di CVN-07 di tengah badai; carrier landing tersulit.

## Fitur

- Three.js r149 (vendored offline, tanpa network request)
- Chase view + kokpit 3D dengan gauge analog hidup (airspeed, attitude, altitude, kompas)
- HUD lengkap: kompas strip, tape SPD/ALT, VSI/AGL, fuel/hull, minimap radar terrain real-time
- Fisika arcade: throttle, flaps, gear, fuel & hull berpengaruh, stall, combo skor
- Terrain prosedural: pulau, pohon, desa, jalan, laut berkilau matahari, awan, hujan, kilat
- Kontrol: ↑/↓ pitch, ←/→ roll, W/S throttle, G gear, F flaps, C kamera, V ganti misi, Spasi drop suplai, R ulang, H bantuan, mouse drag orbit kamera, wheel throttle

## Main

Buka `game/index.html` di desktop Chrome (tanpa server pun bisa lewat `file://`, atau `node serve.ts` bila tersedia). Semua file game ada di bawah `game/` — tanpa build step, tanpa network.

## Lisensi

MIT — lihat `LICENSE`.

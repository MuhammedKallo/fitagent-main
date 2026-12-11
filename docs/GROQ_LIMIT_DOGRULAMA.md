# Groq limit tanısı ve araç sonucu küçültme

Bu dosya önceki limit tanısının tarihli kaydıdır. **11 Aralık `draft_id` düzeltmesinden sonra tek canlı API akışı geçti**; üçüncü istek, bağımsız son doğrulama, geçici SQLite kaydı ve GET ayrı doğrulandı. Yeni sonuç: [araç protokolü raporu](GROQ_ARAC_DOGRULAMA.md). Aşağıdaki “henüz geçmedi” ifadeleri eski koşulara aittir.

## Canlı sonuç

Sentetik `home_dumbbell_mat_45` profiliyle ilk canlı denemede arama ve planlama araçları gerçekten çalıştı. İki araç sonucunun gönderildiği **üçüncü model isteğinde HTTP 429** alındı. Sağlayıcı mesajı açıkça **tokens per minute (TPM)** dedi; güvenli sayısal başlık **8000 token/dakika**, `Retry-After` **1 saniye** bildirdi. TPM başlıklarının her yanıtta bulunması tek başına tanı için kullanılmadı.

| Deneme | Üçüncü istekte mesaj boyutu | Sonuç |
| --- | ---: | --- |
| Küçültmeden önce | 14.325 bayt | 429, TPM, `groq_rate_limited` |
| Küçültmeden sonra | 11.222 bayt | 400; ham gövde kaydedilmedi |
| Güvenli sağlayıcı koduyla son kontrol | 11.222 bayt | 400, `provider_code=tool_use_failed` |

Boyutlar ölçülen JSON mesaj baytlarıdır, token sayısı değildir. Araç şemaları bu üç denemede 3.530 bayttı. Üçüncü istekte mesaj yükü yaklaşık %21,7 azaldı; ikinci istekte 11.265 → 8.462 bayta düştü. Model ayarları, örnek profil, katalog ve doğrulama kuralları korundu. İsteklerde üretilen ID/tarihler doğal olarak değişir; bunlar ayrı canlı denemelerdir.

**Üçüncü istek henüz geçmedi.** Küçültme sonrası bu örnekte 429 yerine sağlayıcının `tool_use_failed` hatası görüldü. Bu bulgu tam agent akışının veya final plan kaydının başarılı olduğu anlamına gelmez; dördüncü isteğin limite takılmayacağını da kanıtlamaz. Canlı tanıda veritabanına plan yazılmadı. Güvenli, gövdesiz metaveri: [groq_limit_evidence.json](groq_limit_evidence.json).

İlk deneme en fazla üç, sonraki iki tanı akışı en fazla dört model isteğiyle sınırlandı; her biri üçüncü istekte hata alıp durdu. Toplam dokuz canlı model isteği yapıldı. Bir izin incelemesi zaman aşımında süreç hiç başlamadı; izin verilen tek tekrar kullanıldı. 429 sonrası otomatik HTTP retry, sessiz kural tabanlı fallback veya arka planda yeniden deneme eklenmedi.

## Güvenli log

`backend/app/groq_client.py:log_http_error` yalnız şu alanları yazar:

- HTTP durumu.
- `limit_type`: `tpm`, `rpm`, `tpd`, `rpd`, `multiple` veya `unknown`; kaynak alanı `provider_field` / `provider_message` / `unknown`.
- İzinli sabit sağlayıcı kodu veya `unknown`; örneğin `tool_use_failed`.
- Doğrulanmış sayısal `Retry-After` veya normalize UTC HTTP tarihi; geçersiz değer yazılmaz.
- Doğrulanmış sayısal token/istek limit ve kalan başlıkları.

Hata gövdesi yalnız bellekte, en fazla 16 KiB olarak tanı için ayrıştırılır. Anahtar, Authorization, ham mesaj/gövde, modelin başarısız tool argümanları, organizasyon kimliği, kişisel profil veya serbest not loglanmaz. Gövde bozuk/çok büyükse HTTP hatası korunur ve limit `unknown` kalır. TPM başlıkları var diye RPM/RPD hatası TPM olarak etiketlenmez.

Groq'un [resmi limit belgesi](https://console.groq.com/docs/rate-limits), token başlıklarının TPM'ye, request başlıklarının RPD'ye ait olduğunu ve 429 durumunda `retry-after` dönebileceğini belirtir. Hesaba özgü 8000 sınırı bu canlı yanıttan doğrulandı.

## Küçültme ve çıktı bütçesi

`workout_agent.py` arama sonucunda yalnız `id`, `muscle_groups`, `exercise_type`, `movement_tags` gönderir. Ortam, seviye, ekipman ve hareket kısıtları gerçek `search_exercises` içinde sunucuda uygulanır. Tekrar eden ad/seviye/ekipman alanları ve açıklamalar modele gönderilmez; public katalog endpoint'i değişmedi.

Planlama aracı gerçek Python planlayıcısını kullanmaya devam eder. Dolu reçete alanları, ID/tarih, hedef/kaynak, günler ve süreler korunur; kullanılmayan `null` tekrar/süre alternatifleri gönderilmez. Pydantic eksik optional alanları doğrulama ve API yanıtı için tekrar `None` olarak tamamlar. Kullanıcı JSON'u ve araç sonuçları gereksiz boşluklar olmadan serileştirilir.

`max_completion_tokens=8192` **azaltılmadı**. Önce girişteki tekrarlar küçültüldü; uzun haftalık plan için çıkış bütçesini kısmak yeni bir kesilme riski yaratabilirdi. Yedi gün/60 dakika/çok ekipmanlı taslağın kayıpsız taşınıp bağımsız doğrulamadan geçtiği sahte istemci testi eklendi; bu canlı yedi günlük çıktı testi değildir. Sağlayıcı `finish_reason=length` döndürürse artık `groq_output_truncated` ile durulur; eksik JSON kaydedilmez ve otomatik tekrar başlatılmaz.

Final taslağın mevcut bağımsız Python doğrulaması, oturum/kısıt kontrolleri ve geçersiz planı kaydetmeme kuralı korunur.

## Çalıştırılan kontroller

- `backend/.venv/bin/python -B -m pytest backend/tests -q -p no:cacheprovider`: **209 geçti**, mevcut bir TestClient deprecation warning'i.
- `EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1 npm run lint -- --no-cache`: başarılı.
- `npm run typecheck -- --incremental false`: başarılı.
- Yeni testler: TPM/RPM/TPD/RPD ayrımı, belirsiz limit, sayısal/HTTP tarihli Retry-After, bozuk gövde/header ve anahtar/profil/gövde sızıntısı olmaması, 429'da tek HTTP isteği, kesilmiş çıktıda durma, yedi günlük taslağın korunması.

Kalan canlı engel: sağlayıcının üçüncü istekte ürettiği `tool_use_failed` hatası. Bu kod başarısız model argümanlarının içeriğini bu raporda açıklamaz; ham gövde veya başarısız üretim metni kaydedilmedi. Sorunu çözülmüş gibi gösteren bir başarı kaydı oluşturulmadı.

# FitAgent prompt karşılaştırması — 6 Aralık 2026

Bu ortamda backend Groq anahtarı yoktu. **Canlı karşılaştırma yapılmadı; kazanan prompt, başarı yüzdesi veya model çıktısı iddia edilmiyor.** Makine tarafından üretilen durum kaydı: [prompt_comparison_status.json](prompt_comparison_status.json). `runs: []` gerçek model çalıştırılmadığını gösterir.

## Değişen tek bileşen: sistem prompt'u

| Sürüm | Dosya | İçerik |
| --- | --- | --- |
| Temel | `backend/prompts/workout_basic_v1.txt` | Genel plan isteği, araç kullanımını ve JSON çıktısını kısa biçimde söyler. |
| Yapılandırılmış | `backend/prompts/workout_agent_v1.txt` | Araç sırası, sabit sunucu kısıtları, ekipman anlamı, süre hesabı, JSON biçimi, doğrulama/onarım ve çağrı sınırlarını açıklar. |

İki koşulda da backend kontrolleri aynıdır; temel prompt'a daha gevşek ekipman veya doğrulama kuralı verilmez. İki prompt da aynı kullanıcı JSON'unu (`planning_data` + `plan_schema`) görür. `generate_agent_plan(..., prompt_override=...)` yalnız yerel karşılaştırma betiğinden kullanılır; mobil/API kullanıcısı bu dosyayı veya sistem prompt'unu değiştiremez. Revizyon prompt'u `workout_revision_v1.txt` bu plan üretimi karşılaştırmasına dahil değildir.

## Sabit tutulanlar

- Aynı `GROQ_MODEL` (varsayılan `openai/gpt-oss-20b`), temperature 0, `max_completion_tokens=8192`, aynı timeout.
- `backend/fixtures/demo_profiles.json` içindeki aynı iki sentetik profil: başlangıç/ev/dambıl+mat/üç gün/45 dakika ve başlangıç/ev/ekipmansız/üç gün/15 dakika.
- Aynı JSON katalog, aynı `search_exercises`, `create_workout_schedule`, `validate_workout_plan` şemaları ve gerçek işlevleri.
- Aynı 12 model / 20 araç / 3 farklı taslak / 120 saniye bütçesi ve bağımsız son doğrulama.
- Aynı API adapter'ı, aynı kişisel veri allowlist'i. Ad, tam doğum tarihi ve notlar modele gönderilmez.

## Çalıştırma

Proje kökünde, anahtar yalnız yerel `backend/.env` içinde tanımlıysa:

```sh
source backend/.venv/bin/activate
python -m backend.scripts.compare_prompts \
  --output /private/tmp/fitagent-prompt-comparison.json
```

Her profil iki prompt ile birer kez çalışır: toplam dört canlı agent çalışması. Bu işlem gerçek model kotasını kullanır. Anahtar eksikse sıfır çalışma ve `not_verified` kaydı oluşur. Başarısız sağlayıcı isteği uydurma plan veya kural tabanlı fallback üretmez.

## Kaydedilen ölçüler

`runs` içinde profil etiketi, prompt dosyası, hata kodu veya başarı, şemaya uygun final çıktı, gerekli Python araçlarının çalışması ve model istek sayısı kaydedilir. `draft_attempts` farklı değerlendirilen taslak sayısı, `draft_retries` ilk taslaktan sonraki farklı taslak sayısı, `repair_requests` sunucunun açık onarım istekleri, `failed_validations` reddedilen doğrulama sonuçlarıdır. Aynı taslağı tekrar göndermek yeni taslak gibi sayılmaz. Geçerli son plan için ekipman, gün, süre, ortam ve seviye kontrolleri bağımsız validator sonucundan alınır. Son plan oluşmadıysa kısıt kontrolü `null` kalır; bilinmeyen durum başarılı sayılmaz.

`requested_tools` modelin istediği izinli araçları, `executed_tools` başarıyla çalışan Python araçlarını, `forwarded_tool_results` sonraki bir model isteğine gerçekten eklenmiş araç sonucu sayısını kaydeder. `output_format` ve `independent_validation`, final plan oluşmadığında `null` kalır. Rapor, çalıştırma zamanını UTC `generated_at` alanında taşır; bütçe değerleri doğrudan agent sabitlerinden alınır.

`events` yalnız güvenli olay kayıtlarını içerir: `agent_tool_executed name=...`, `agent_request call=... forwarded_tool_results=...`, `agent_validation valid=... attempt=...`. Araç argümanı, profil, token, not veya gizli muhakeme saklanmaz. Temel/yapılandırılmış prompt'un araç şemalarını ve başlangıç verisini aynı tuttuğu bir **sahte istemci protokol testiyle** kontrol edilir; bu test canlı prompt kalitesi karşılaştırması değildir.

Tek koşu bir sınıf gösterimidir; temperature 0 bile sağlayıcıdan mutlak deterministik sonuç garantisi değildir. Gerçek sonuçlar elde edilene kadar iki prompt hakkında deneysel üstünlük sonucu çıkarılmamalıdır.

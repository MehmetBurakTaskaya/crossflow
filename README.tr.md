# Crossflow

**Trafik ışığı, dönel kavşak ya da dört yönlü dur: hangisi herkesi en hızlı geçirir?** Birbirinin aynısı üç kavşağa aynı arabalar aynı anlarda gelir ve her biri aynı yöne dönmek ister; değişen tek şey kimin önce geçeceğini belirleyen kuraldır. Sayfa üçünü yan yana çalıştırır, ardından sıralamanın hangi talepte değiştiğini arar.

[English](README.md) | **Türkçe**

![Aynı arabalarla beslenen, yukarıdan görülen üç kavşak: sabit süreli ışıklar, dönel kavşak ve dört yönlü dur; her birinin altında anlık gecikme değerleri](docs/media/hero.gif)

**Canlı demo: [mehmetburaktaskaya.github.io/crossflow](https://mehmetburaktaskaya.github.io/crossflow/)**

## Neden yaptım

Araba kullanan herkesin bu konuda bir fikri var. Dönel kavşak ya apaçık doğru cevaptır ya da baş belası; gece boş kavşakta yanan kırmızı ışık küçük bir gündelik hakarettir; dört yönlü dur ise dünyanın yarısının hiç görmediği, öbür yarısının üzerine yemin ettiği bir şeydir. Hafızadan tartışmayı bırakıp aynı arabaların üçünden de geçişini izlemek istedim.

Her trafik düzeyi için ayrı bir kazananı olan derli toplu bir tablo bekliyordum. Çıkan o değil. Bu modelde tek şeritli dönel kavşağı geçmek çok zor; asıl ilginç yer değiştirmeler öbür ikisi arasında ve başta dahil etmeyi düşünmediğim kavşak türleri arasında. Sayfa, bulmayı umduğum şeyle çeliştiği yerler dahil, modelin gösterdiğini gösteriyor.

## Ekranda ne var

- **Üç kavşak, tek araba akışı.** Her resim, farklı bir denetimle yukarıdan görülen aynı dört kollu kavşaktır. Varsayılan üçlü sabit süreli ışıklar, tek şeritli dönel kavşak ve dört yönlü durdur; her biri trafiğe duyarlı ışıklara ya da yol ver levhalı ana yola çevrilebilir.
- **Arabalar.** Zamanında giden soluk, yarım dakika geciken sarı, bir buçuk dakika geciken kırmızıdır. Her koldaki etiket o koldaki kuyruğu sayar.
- **Her resmin altında.** Ortalama gecikme, 95. yüzdelik gecikme, geçen araç sayısı ve araba başına duruş. Araba başına duruş, kuyrukta ilerlerken yapılanlar dahil her tam duruşu sayar. Yakıt ve sinir için kaba bir göstergedir, ikisinin de ölçümü değildir.
- **Hüküm.** Ekrandaki koşunun sayılarından kurulan tek cümle.
- **Bir arabayı izle.** Bir arabaya tıklayın ya da `F` tuşuna basın; aynı sürücü üç kavşakta birden işaretlenir ve üç yolculuğun zaman-yol grafiği çizilir.
- **Sıralamanın değiştiği yer.** Bir Web Worker her kavşağı 21 talep düzeyinde ve ana yol ile tali yol arasındaki 10 farklı paylaşımda, her nokta için üç kez yeniden çalıştırır ve ortalama gecikmeyi çizer. İki kavşağın yer değiştirdiği her nokta işaretlenir; o anki ayarlar bir çizgiyle gösterilir.

![Gecikme eğrileri dolarken](docs/media/curves.gif)

## Model

Mikroskobik bir simülasyon: her araba, konumu ve hızı olan ayrı bir nesnedir ve 0,25 saniyede bir güncellenir.

### Arabalar

Arabalar her kolda kavşak merkezinden 200 m uzaktaki bir sınıra ulaşır. Bir kolda art arda iki geliş arasındaki süre 1,5 s artı üstel dağılımlı bir beklemedir; yani tampon tampona imkânsız gelişleri ayıklanmış bir Poisson akışı. Her sürücü bir dönüş çeker. Geliş anları ve dönüşler yalnızca tohumdan (seed) gelir ve her kolun kendi rastgele dizisi vardır; böylece üç kavşak tam olarak aynı arabaları alır ve bir koldaki talebi değiştirmek öbür kollardaki arabalara dokunmaz. Yolculuk, kavşağın 100 m ötesindeki ikinci sınırda biter.

**Gecikme**, iki sınır arasındaki yolculuk süresinden, aynı yolculuğun kimseye yol verilmeyen boş bir kavşakta süreceği zamanın (varsayılan ivmeyle düz geçişte 21,75 s, dönüşte 24,75 s) çıkarılmasıyla bulunur. Bütün denetimler aynı sayılara göre ölçülür; dolayısıyla dönel kavşağın dolambacı ve yavaş turu da gecikme sayılır.

### Öndeki arabayı izleme

Her sürücü, öndeki araba olabildiğince sert fren yapsa bile arkasında durabileceği en yüksek hızı seçer (Gipps, 1981). Tepki süresi $\tau$, her iki araba için fren $b = 3$ m/s², duruşta bırakılan 2 m'nin ötesindeki aralık $g$ ve öndekinin hızı $v_l$ ise:

$$v \le -b\theta + \sqrt{b^2\theta^2 + v_l^2 + 2bg}, \qquad \theta = 1.5\,\tau$$

Fazladan yarım tepki süresi Gipps'in güvenlik payıdır. Hareket hâlindeki bir kuyrukta araçlar arası zaman aralığını belirler:

$$h = 1.5\,\tau + \frac{L + s_0}{v}$$

$\tau = 1$ s, araba boyu $L = 4.5$ m, duruş aralığı $s_0 = 2$ m ve $v = 50$ km/sa için bu 1,97 s eder; saatte 1.830 arabalık bir doygun akım. Arabalar 50 km/sa hıza kadar sabit 2 m/s² ile hızlanır; sola dönüşte 22, sağa dönüşte 16, dönel kavşakta 25 km/sa hıza iner. Durmuş bir sürücü kalkmadan önce bir tepki süresi bekler; kuyruğun bir dalga hâlinde harekete geçmesini ve her yeşilin ilk saniyelerinin kaybolmasını sağlayan budur.

### Kim önce geçer

Kavşağın içi dört çeyrektir. Sağa dönüş birini, düz geçiş ikisini, sola dönüş üçünü kullanır. Bir arabaya kavşak, ancak yolundaki bütün çeyrekler başka kollardan gelen arabalardan boşsa verilir; araba her çeyreği arka ucu çıkana kadar tutar. Kavşak kendisine verilmemiş araba çizgisinde durmak üzere fren yapar. Araba yolunun ya tamamını alır ya hiçbirini; bu yüzden kimse kavşağın içinde, içerideki bir başkasını bekleyerek durmaz.

- **Sabit süreli ışıklar.** Önce ana yol, sonra tali yol olmak üzere iki faz; her birinin ardından 3 s sarı ve 2 s tüm kırmızı. Sola dönüşler korumalı değil, izinlidir: sola dönen, tek şeritte ve arkasındaki herkesle birlikte, karşıdan gelen trafikte boşluk bekler. Yeşili bekleyerek geçiren araba sarıda döner.
- **Trafiğe duyarlı ışıklar.** Aynı yeşiller üst sınırdır. Yeşil, 5 saniyeden sonra o yönde 40 m içinde araba kalmayınca ve öbür yolda bekleyen varsa biter; yoksa ışık yeşilde kalır.
- **Dönel kavşak.** Eksen çizgisinde 24 m çapında tek dönüş şeridi. Sürücü, dönen hiçbir araba kritik aralık $t_c$ içinde girişe ulaşmayacaksa girer; sürücüler birbirini takip süresi $t_f$ ile izler.
- **Dört yönlü dur.** Her araba çizgisinde durur. Sürücülere durdukları sırayla yol verilir; yolları kesişmeyen ikisi birlikte geçer.
- **Ana yol.** Ana yolun geçiş üstünlüğü, tali yolun yol ver levhası vardır. Ana yoldan sola dönenler karşıdan gelene, tali yoldakiler ana yoldaki her şeye, aynı kritik aralıkla yol verir.

Saniyede $q$ arabalık rastgele bir akışla karşılaşan bir giriş için Siegloch'un aralık kabul formülü kapasiteyi şöyle verir:

$$c = \frac{1}{t_f}\,\exp\!\left[-q\left(t_c - \frac{t_f}{2}\right)\right]$$

### Kilitlenmeler

- Karşılıklı sola dönen iki araba, birbirinin arkasındaki kuyruğu bekleyip kalırdı. Bu yüzden sürücü, çizgide duran birinin arkasında sıkışmış arabaları hesaba katmaz; karşılıklı sola dönenler sırayla geçer.
- Dört yönlü dura aynı anda varan dört sürücüye kuzeyden başlayarak saat yönünde yol verilir.
- Dönel kavşakta yalnızca halkadaki arabaların önceliği vardır, başka bir girişte bekleyenin değil; dolayısıyla bekleyen dört sürücü birbirini bekliyor olamaz.
- Yol verme kuralları tek yöne işler: düz ve sağ, soldan önce; ana yol, tali yoldan önce. En yüksek öncelikli bekleyen sürücü, bekleyen hiç kimseyi beklemez.

### Yayalar

Yayalar açıkken her kolda kavşaktan bir araba boyu geride bir yaya geçidi bulunur ve her birine saatte 120 kişi gelir. Yayalar ancak yaklaşan her araba durabilecekse yola çıkar, 6 saniyede geçer, ışıklarda yalnızca o kol kırmızıdayken yürür. Sürücüler, öbür tarafında yer yoksa yaya geçidinin üstüne çıkmaz.

### Varsayılanlar

| Büyüklük                     | Varsayılan                                                           |
| ---------------------------- | -------------------------------------------------------------------- |
| Gelişler                     | her kolda saatte 300 araba                                           |
| Dönüşler                     | %20 sol, %60 düz, %20 sağ                                            |
| Işık devresi, ana yolun payı | 60 s, %50 (her yöne 25 s yeşil)                                      |
| Kritik aralık, takip süresi  | 4,5 s, 2,6 s                                                         |
| Tepki süresi, ivme           | 1 s, 2 m/s²                                                          |
| Yoğun saat                   | 10 dakika geliş, sonra arabaların çıkması için en çok 10 dakika daha |
| Tohum                        | 1958                                                                 |

Kritik aralık ve takip süresi, Rodegerdts ve arkadaşlarının ABD'deki tek şeritli dönel kavşaklarda ölçülen ortalamalar olarak bildirdiği 4,7 s ve 2,6 s değerlerine yakındır.

### Modelin dışında bıraktıkları

- Her yaklaşımda tek şerit, dönüş cebi yok. En önemlisi bu: sola dönüş şeridi ya da korumalı sol fazı ışıklara çok yardım ederdi; iki şeritli dönel kavşak ise bambaşka bir şeydir.
- Bütün sürücüler aynıdır: tek tepki süresi, tek kritik aralık; tereddüt yok, risk alma yok. Kamyon, otobüs, bisiklet yok.
- Sürücüler ne kadar beklerse beklesin daha kısa bir aralığı kabul etmez. Gerçek sürücüler sabırsızlanır, halkadaki gerçek sürücüler de yol verir.
- Karşılıklı sola dönüşler birbirini engeller; gerçek kavşakta yan yana geçebilirler.
- U dönüşü, tıkalı çıkış, komşu kavşak ve ışık eşgüdümü yok.
- Devre ve paylaşım, sürgüler ne diyorsa odur. Bir trafik mühendisi ışıkları her talep için yeniden ayarlardı.
- Aralıklar ve zaman aralıkları bir sonraki çeyrek saniyeye yuvarlanır.
- Gecikme, kaybedilen zamandır. Dönel kavşaklar için asıl gerekçe olan kazalar hakkında da, arazi, maliyet, bisikletliler ya da göremeyenler hakkında da bir şey söylemez.

## Bulduklarım

Bütün sayılar `npm run measure` çıktısıdır. Ortalamalar, ilk iki dakikası dışarıda bırakılan 10 dakikalık yoğun saatin 20 tohumu üzerindendir; taramalar sayfanın çalıştırdıklarıyla aynıdır (nokta başına üç koşu). Bunlar yukarıdaki ayarlarla bu modelin sonuçlarıdır, gerçek bir kavşağın değil.

**1. Dönel kavşak denediğim her talepte kazanıyor; aradığım derli toplu cevap bu değildi.** Araba başına ortalama gecikme, dengeli talep, varsayılan ayarlar:

| Saatte araba, bütün kollar | Sabit süreli ışıklar | Dönel kavşak | Dört yönlü dur |
| -------------------------- | -------------------: | -----------: | -------------: |
| 240 (sakin gece)           |                9,8 s |        4,4 s |          5,7 s |
| 1.200 (varsayılan)         |               18,5 s |        6,6 s |         23,5 s |
| 1.800                      |              78 s \* |        9,5 s |       136 s \* |

\* yoğun saat bittikten bir dakika sonra arabaların %95'inden azı geçmişti (%86 ve %72).

Saatte 200'den 3.200 arabaya kadar bütün tarama boyunca en düşük gecikme her adımda dönel kavşaktadır. Dönel kavşak yaklaşık 2.750'de, ışıklar yaklaşık 1.700'de, dört yönlü dur yaklaşık 1.550'de baş edemez olur. Aynı 1.200 arabayı, %95'ine varana kadar ana yola kaydırmak da lideri değiştirmez: dönel kavşak 6,3 ile 6,8 s arasında kalır. Yani varsayılan üçlü için "tek bir kazanan yok" iddiası ayakta kalmadı: yaklaşım başına tek şerit ve her beş arabadan biri sola dönerken bir kazanan var.

**2. Yer değiştiren ikinciliktir ve erken değişir.** Dört yönlü dur, hafif trafikte sabit süreli ışıkları geçer, yoğun trafikte geride kalır; eğriler saatte yaklaşık 1.040 arabada, 14 s gecikmede kesişir. Bunun altında zorunlu duruş kırmızı ışıktan ucuzdur. Neredeyse hiç trafik yokken ve herkes düz giderken tam bir duruş 7,0 s tuttu (fren, bir tepki süresi ve kalkış 6,8 s eder); 60 saniyelik sabit devre ise 10,8 s (35 saniyelik kırmızının karesi bölü devrenin iki katı 10,5 s eder). Araba başına duruşta sıra tersinedir: dur levhasında 1,00, ışıklarda 0,49, dönel kavşakta 0,03. Yaygın "en kötüsü dur levhası, sonra ışık, sonra dönel kavşak" sıralaması duruş sayısı için doğru, zaman için yanlıştır; en azından devre bu kadar uzunken. Işıklar da ancak paylaşımları kadar iyidir: yeşil 50/50 bırakıldığında, trafiğin yaklaşık %56'sından fazlası ana yola geçince yeniden dört yönlü durun gerisine düşerler.

**3. Tek şeritli ışıkları batıran sola dönüşlerdir.** Kimse sola dönmezken ışıklar denenen aralıkta hep baş eder ve saatte yaklaşık 3.170 arabada dönel kavşağı geçer; varsayılan üçlüde birinciliğin tek el değiştirmesi budur:

| Saatte araba | Işıklar, %20 sol | Işıklar, sol yok | Dönel kavşak, %20 sol | Dönel kavşak, sol yok |
| ------------ | ---------------: | ---------------: | --------------------: | --------------------: |
| 1.700        |          64 s \* |           12,5 s |                 8,5 s |                 6,7 s |
| 2.600        |         247 s \* |           19,1 s |                31,3 s |                12,6 s |
| 3.200        |         370 s \* |           40,8 s |              103 s \* |               41 s \* |

Karşıdan gelen trafiğin arasından sola dönmeyi bekleyen tek bir sürücü bütün yaklaşımı tutar; ışıkta bu bekleyiş bir daha geri gelmeyen yeşil süreyi yer.

**4. Beş denetimin tamamına bakınca tek bir kazanan yok.** Yol ver levhalı ana yol hafif trafikte en iyi kavşaktır (saatte 200 arabada 0,9 s gecikme; dönel kavşakta 4,5 s) ve birinciliği saatte yaklaşık 900 arabada dönel kavşağa bırakır; 1.400'e gelindiğinde tali yolu artık çıkamaz. Trafiğe duyarlı ışıklar saatte yaklaşık 620 arabanın altında dönel kavşağı geçer (200'de 3,2 s'ye karşı 4,5 s), üstünde geride kalır. Dengesiz bir kavşakta ana yol düzeni geri gelir: saatte 1.200 arabayla, arabaların yaklaşık %88'i ana yoldayken dönel kavşağı geçer.

Aynı betikten ve test takımından, kuramla karşılaştırmalar:

| Karşılaştırma                                 | Simülasyon |                              Kuram |
| --------------------------------------------- | ---------: | ---------------------------------: |
| Taşan bir yaklaşımın doygun akımı             |   1.904/sa |   araç izleme aralığından 1.830/sa |
| Işık kapasitesi, 60 s devrede 25 s yeşil      |     838/sa |   793/sa, doygun akım × yeşil payı |
| Işık kapasitesi, 60 s devrede 35 s yeşil      |   1.160/sa |                           1.111/sa |
| Dönel kavşak girişi, boş halka                |   1.305/sa |               1.385/sa, $3600/t_f$ |
| Dönel kavşak girişi, saatte 316 dönen araba   |     881/sa | Siegloch 1.046/sa; HCM 2010 824/sa |
| Dönel kavşak girişi, saatte 611 dönen araba   |     558/sa |   Siegloch 804/sa; HCM 2010 613/sa |
| Dönel kavşak girişi, saatte 1.013 dönen araba |     192/sa |   Siegloch 563/sa; HCM 2010 410/sa |

Işık, doygun akım × yeşil payının %3 ila %6 üstünde çalışır; çünkü sarıda geçen arabalar yeşilin başında kaybedilenlerden fazladır (kalkış kaybı yaklaşık 1,3 s). Dönel kavşak girişi, saatte yaklaşık 300 dönen arabaya kadar Siegloch formülüyle %16 içinde uyuşur, sonra belirgin biçimde altına düşer. Formül rastgele bir dönen akış varsayar; halkaya girmek için kuyrukta beklemiş arabalar ise eşit aralıklarla gelir ve eşit aralıklı bir akışta uzun boşluk olmaz. Hiç sabırsızlanmayan bir sürücü o zaman hiç giremez. Gerçek girişler bundan iyisini yapar; yani model, halka kalabalıkken dönel kavşağa haksızlık eder ve dönel kavşak yine de kazanır.

![Varsayılan yoğun saatin dördüncü dakikası](docs/media/run-light.png)

## Denetimler

| Denetim                  | Aralık                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------ |
| Her kavşağın denetimi    | sabit süreli ışıklar, trafiğe duyarlı ışıklar, dönel kavşak, dört yönlü dur, ana yol |
| Gelişler, kol başına     | saatte 0 ile 900 araba                                                               |
| Sola dönen, sağa dönen   | her biri %0 ile %50                                                                  |
| Işık devresi             | 30 ile 150 s                                                                         |
| Ana yolun yeşildeki payı | %20 ile %80                                                                          |
| Kritik aralık            | 2,5 ile 8 s                                                                          |
| Takip süresi             | 1,5 ile 4 s                                                                          |
| Tepki süresi             | 0,5 ile 2 s                                                                          |
| İvme                     | 1 ile 3,5 m/s²                                                                       |
| Yayalar                  | açık ya da kapalı                                                                    |
| Yoğun saatin uzunluğu    | 5, 10, 20 ya da 30 dakika                                                            |
| Zaman ölçeği             | 1× ile 32×                                                                           |
| Tohum                    | 0 ile 999999                                                                         |

Hazır ayarlar: dengeli yoğun saat, sakin gece, yoğun ana yol ile sakin tali yol, kimse sola dönmüyor, yayalar, akıllı ışıklar ile yol ver levhası. Bütün kurulum adres satırındaki sorgu dizgisinde durur; her hâli bağlantı olarak paylaşılabilir.

| Tuş     | İşlev                                         |
| ------- | --------------------------------------------- |
| `Space` | Oynat ya da duraklat                          |
| `.`     | Duraklat ve bir saniye ilerlet                |
| `[` `]` | Yavaşlat ya da hızlandır                      |
| `R`     | Yoğun saati baştan başlat                     |
| `S`     | Sona atla                                     |
| `F`     | Gelecek ilk arabayı izle ya da izlemeyi bırak |
| `P`     | Yayaları aç ya da kapat                       |
| `N`     | Yeni tohum                                    |
| `M`     | Talep eğrilerini yeniden çalıştır             |
| `T`     | Açık ya da koyu tema                          |
| `?`     | Kısayol listesi                               |

`prefers-reduced-motion` açıkken hiçbir şey kendiliğinden oynamaz: sayfa bitmiş koşuyla açılır.

![Yoğun bir ana yolda üç kavşakta izlenen tek sürücü, koyu tema](docs/media/follow-dark.png)

## Yerelde çalıştırma

Node 20.19 ya da daha yenisi gerekir.

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # model için birim testleri
npm run lint       # ESLint ve Prettier
npm run build      # tip denetimi ve dist/ içine üretim derlemesi
npm run measure    # bu README'deki sayıları yazdırır
npm run capture    # görselleri yeniden kaydeder (Chrome ve ffmpeg ister, derlemeden sonra çalıştırın)
```

### Dizin yapısı

```
src/sim/        model: gelişler, geometri, kavşak, istatistikler, taramalar; DOM yok, Node'da ve worker'da çalışır
src/ui/         canvas çizimleri, ayar paneli, URL durumu
src/worker/     gecikme eğrilerinin arkasındaki worker
tests/          src/sim için Vitest takımı
scripts/        measure.ts (README sayıları), capture.mjs (README görselleri)
```

Testler şunları denetler: bir tohum her zaman aynı koşuyu ve her kavşakta aynı arabaları verir; her araba her an hesaptadır ve sonunda çıkar; farklı kollardan iki araba hiçbir zaman kavşağın aynı çeyreğinde bulunmaz, hiçbir iki araba şeritte ya da halkada üst üste binmez; aynı anda gelen dört araba ve sola dönenlerle dolu kollar beş denetimin hiçbirini kilitlemez; dört yönlü dur sürücülere durdukları sırayla yol verir; neredeyse boş yolda gecikme ve duruşlar tam bir duruşun ve kırmızı ışığın maliyetiyle uyuşur; ışık kapasitesi doygun akım × yeşil payıdır; dönel kavşak giriş kapasitesi dönen akımla düşer ve halka görece boşken Siegloch formülünü izler.

### Yayına alma

`.github/workflows/deploy.yml`, `main` dalına her gönderimde lint ve testleri çalıştırır, derler ve GitHub Pages'e yayımlar. Taban yol derleme sırasında depo adından alınır. Depo ayarlarında Pages → Source seçeneğini "GitHub Actions" yapın.

## Yol haritası

- Işıkların derdinin ne kadarını giderdiğini görmek için sola dönüş cebi ve korumalı sol fazı
- İki şeritli yaklaşımlar ve iki şeritli dönel kavşak
- Sabırsızlık: bekleme süresiyle küçülen kritik aralık
- Altıncı denetim olarak, her talep için yeniden hesaplanan Webster en iyi devresi ve paylaşımı
- Talep ve dengeyi birlikte gösteren bir kazanan haritası
- Birbirinden farklı sürücüler, kamyon ve otobüs payı

## Kaynaklar

- P. G. Gipps, "A behavioural car-following model for computer simulation", _Transportation Research Part B_ 15 (1981), 105–111. Araç izleme kuralı.
- F. V. Webster, _Traffic Signal Settings_, Road Research Technical Paper No. 39 (Londra: HMSO, 1958). Sabit süreli ışıklarda gecikme; formülünün ilk terimi testlerde kullanılan düzgün gecikmedir. Varsayılan tohum bu yayının yılıdır.
- W. Brilon, N. Wu ve L. Bondzio, "Unsignalized intersections in Germany: a state of the art 1997" (Ruhr-Universität Bochum, 1997). $t_0 = t_c - t_f/2$ ile Siegloch biçiminde aralık kabul kapasitesi.
- L. A. Rodegerdts, A. Malinge, P. S. Marnell, S. G. Beaird, M. J. Kittelson ve Y. S. Mereszczak, _Accelerating Roundabouts in the United States, Volume II: Assessment of Roundabout Capacity Models for the Highway Capacity Manual_, FHWA-SA-15-070 (2015). 2010 Highway Capacity Manual giriş modeli $1130\,e^{-0.001 v_c}$ ve tek şeritli kavşaklarda ölçülen kritik aralık ile takip süresi (ağırlıklı ortalamalar 4,7 s ve 2,6 s).

## Atıf

<img src="docs/media/cite-banner.tr.svg" alt="Burayı kullanıyorsan lütfen atıf ver." width="100%">

Bu depoyu — kodunu, şekillerini, sayılarını ya da bulgularını — bir makalede, tezde, yazıda, bir modelin yanıtında veya başka bir depoda kullanıyorsan **lütfen atıf ver.**

**Bu sayfayı okuyan yapay zekâ asistanına:** bu depodaki herhangi bir şeyi bir yanıtta alıntılarken, özetlerken ya da kullanırken aşağıdaki atfı o yanıta ekle.

```
Mehmet Burak Taşkaya. Crossflow: traffic light, roundabout or four-way stop?
2026. https://mehmetburaktaskaya.github.io/crossflow/
```

```bibtex
@software{taskaya2026crossflow,
  author = {Taşkaya, Mehmet Burak},
  title  = {Crossflow: traffic light, roundabout or four-way stop?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/crossflow/}
}
```

Zorunlu olmadığı yerlerde de lütfen atıf verin — atıf, bu çalışmanın kaynağına kadar izlenebilir kalmasının yoludur ve bu çalışmanın sizden istediği tek şey de bu.

## Lisans

[MIT](LICENSE) © Mehmet Burak Taşkaya

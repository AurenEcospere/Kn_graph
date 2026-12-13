# Maladevi Temple, Gyaraspur — Local Video Archive Downloader (Windows PowerShell)
# Requires yt-dlp and ffmpeg (install via: winget install yt-dlp.yt-dlp Gyan.FFmpeg)
$ErrorActionPreference = 'Continue'
$OutDir = Join-Path $PSScriptRoot 'downloaded_mp4s'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$Videos = @(
  @{ Id = 'kLw2yrHZTFQ'; Label = '01 - Maladevi temple in news| Restoration started by ASI' }
  @{ Id = 'D6fWuX-3x0o'; Label = '02 - ग्यारसपुर के 1100 साल पुराने माला देवी मंदिर का होगा जीर्णोद्धार |  #M' }
  @{ Id = 'NF4z9wi9amA'; Label = '03 - 1100 साल पुराने जैन मंदिर को ASI क्यों खोलेगी? 😱 | Mala Devi Temple' }
  @{ Id = 'r4EOP8bcygM'; Label = '04 - 1,100 साल पुराने मंदिर को ASI क्यों खोलेगी? 😳 | Mala Devi Temple #shor' }
  @{ Id = 'rhtSKJ6vNW8'; Label = '05 - क्यों कहतेहो जैनों ने हिन्दू मंदिर बदला,देखो सच्चाई #gyaraspur #vidish' }
  @{ Id = 'sDcdsVwmYFY'; Label = '06 - Maladevi Temple Documentary' }
  @{ Id = 'W60F4H7JcGo'; Label = '07 - माला देवी मंदिर ग्यारसपुर विदिशा जिला पुरातत्व | पर्यटन एवं संस्कृति प' }
  @{ Id = '9_7tCG8ivS4'; Label = '08 - Mala Devi temple: Temple on the edge' }
  @{ Id = '34tOXv7Q24I'; Label = '09 - ग्यारसपुर: जहां बिखरे पड़े हैं कई ऐतिहासिक स्मारक | Gyaraspur, Madhya P' }
  @{ Id = 'OXnDdxnOOU8'; Label = '10 - The temple IN the hill: Maladevi Jain Temple, Gyaraspur, Madhya Prades' }
  @{ Id = 'ERK61Ej-z5k'; Label = '11 - Mala Devi Temple का इतिहास | Pratihara Period Temple' }
  @{ Id = 'GItOmvfnE9w'; Label = '12 - विदिशा,ग्यारसपुर उपेक्षा का शिकार नगर की विश्व धरोहर माला देवी मंदिर।घ' }
  @{ Id = 'zdViPnyg9cQ'; Label = '13 - ग्यारसपुर माला देवी जान ग्यारसपुर की शान है' }
  @{ Id = 'RBP5sPfmQE4'; Label = '14 - Mera Bharat news विदिशा ग्यारसपुर माला देवी मंदिर' }
  @{ Id = 'AGlrotZ8TJM'; Label = '15 - 1600 वर्ष पुराने माला देवी मंदिर की जिसके भीतर जाने पर प्रतिबंध लगा दि' }
  @{ Id = '25IROit88dY'; Label = '16 - The Mysterious Mala Devi Temple of Gyaraspur | Ancient Rock-Cut Wonder' }
  @{ Id = 'j_HjdXaPflo'; Label = '17 - Maladevi Mandir Gyaraspur | Maladevi Temple Gyaraspur | Maladevi Templ' }
  @{ Id = 'eapOsO8omZE'; Label = '18 - Maladevi Temple, Gyaraspur, Madhya Pradesh' }
  @{ Id = 'wvkwwMHhEYc'; Label = '19 - Mala Devi Temple, Gyaraspur: Where Nature Meets Devotion | Hidden Jain' }
  @{ Id = 'Ej9zY5SiefU'; Label = '20 - Mala devi temple of Gyaraspur (Vidisha) mp #vidisha #mp #heritage' }
  @{ Id = 'zCIIuKTDRZU'; Label = '21 - Lecture 9: Guru, Goddess and God at Gyaraspurs Maladevi Jain Temple' }
  @{ Id = 'uvfVYYh3gZs'; Label = '22 - 1200 साल पुराना रहस्यमयी मंदिर 🔱 | Mala Devi Temple | शक्ति की तांत्रि' }
)
foreach ($v in $Videos) {
  Write-Host "Downloading $($v.Label) ($($v.Id))..." -ForegroundColor Cyan
  $url = "https://www.youtube.com/watch?v=$($v.Id)"
  yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --write-sub --write-auto-sub --sub-lang 'hi,en' -o "$OutDir\%(upload_date)s_%(id)s_%(title).60s.%(ext)s" $url
}
Write-Host 'Done! All available MP4 videos saved to downloaded_mp4s\' -ForegroundColor Green
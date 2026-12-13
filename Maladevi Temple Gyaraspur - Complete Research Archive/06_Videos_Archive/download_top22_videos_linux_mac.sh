#!/usr/bin/env bash
# Ready-to-run script to download the 20 curated Maladevi Temple MP4 videos (<=720p, <=150MB)
# Run from a residential network or with --cookies-from-browser chrome/firefox (blocked on cloud VM IP by YouTube googlevideo.com HTTP 403 / anti-bot check).
set -euo pipefail
OUT_DIR="${1:-./videos}"
mkdir -p "$OUT_DIR"

echo '[01/20] Downloading 01_2026_11_04_ASI_Restoration_News_Shivaan (kLw2yrHZTFQ) - 2026 ASI Restoration News & Analysis'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/01_2026_11_04_ASI_Restoration_News_Shivaan_kLw2yrHZTFQ.mp4" 'https://www.youtube.com/watch?v=kLw2yrHZTFQ' || echo 'WARN: failed kLw2yrHZTFQ'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/01_2026_11_04_ASI_Restoration_News_Shivaan_kLw2yrHZTFQ.mp4" || true

echo '[02/20] Downloading 02_2026_11_10_ShwetNews_Vidisha_Maladevi_Restoration (D6fWuX-3x0o) - 2026 Local Hindi News Report (Vidisha)'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/02_2026_11_10_ShwetNews_Vidisha_Maladevi_Restoration_D6fWuX-3x0o.mp4" 'https://www.youtube.com/watch?v=D6fWuX-3x0o' || echo 'WARN: failed D6fWuX-3x0o'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/02_2026_11_10_ShwetNews_Vidisha_Maladevi_Restoration_D6fWuX-3x0o.mp4" || true

echo '[03/20] Downloading 03_2026_11_08_KAALNAMA_Why_ASI_Dismantle_Maladevi (NF4z9wi9amA) - 2026 ASI Dismantling Explainer'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/03_2026_11_08_KAALNAMA_Why_ASI_Dismantle_Maladevi_NF4z9wi9amA.mp4" 'https://www.youtube.com/watch?v=NF4z9wi9amA' || echo 'WARN: failed NF4z9wi9amA'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/03_2026_11_08_KAALNAMA_Why_ASI_Dismantle_Maladevi_NF4z9wi9amA.mp4" || true

echo '[04/20] Downloading 04_2026_11_07_SilentIndiaFiles_ASI_Dismantle_Short (r4EOP8bcygM) - 2026 ASI Dismantling Short'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/04_2026_11_07_SilentIndiaFiles_ASI_Dismantle_Short_r4EOP8bcygM.mp4" 'https://www.youtube.com/watch?v=r4EOP8bcygM' || echo 'WARN: failed r4EOP8bcygM'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/04_2026_11_07_SilentIndiaFiles_ASI_Dismantle_Short_r4EOP8bcygM.mp4" || true

echo '[05/20] Downloading 05_2026_11_13_ChannelMahalaxmi_Jain_Hindu_Debate (rhtSKJ6vNW8) - 2026 Jain vs Hindu Heritage Debate'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/05_2026_11_13_ChannelMahalaxmi_Jain_Hindu_Debate_rhtSKJ6vNW8.mp4" 'https://www.youtube.com/watch?v=rhtSKJ6vNW8' || echo 'WARN: failed rhtSKJ6vNW8'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/05_2026_11_13_ChannelMahalaxmi_Jain_Hindu_Debate_rhtSKJ6vNW8.mp4" || true

echo '[06/20] Downloading 06_ASI_Bhopal_Circle_Official_Maladevi_Documentary (sDcdsVwmYFY) - Official ASI Bhopal Circle Documentary'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/06_ASI_Bhopal_Circle_Official_Maladevi_Documentary_sDcdsVwmYFY.mp4" 'https://www.youtube.com/watch?v=sDcdsVwmYFY' || echo 'WARN: failed sDcdsVwmYFY'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/06_ASI_Bhopal_Circle_Official_Maladevi_Documentary_sDcdsVwmYFY.mp4" || true

echo '[07/20] Downloading 07_Vidisha_District_Archaeology_Tourism_Maladevi (W60F4H7JcGo) - District Archaeology & Tourism Council Vidisha'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/07_Vidisha_District_Archaeology_Tourism_Maladevi_W60F4H7JcGo.mp4" 'https://www.youtube.com/watch?v=W60F4H7JcGo' || echo 'WARN: failed W60F4H7JcGo'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/07_Vidisha_District_Archaeology_Tourism_Maladevi_W60F4H7JcGo.mp4" || true

echo '[08/20] Downloading 08_Swarajya_Maladevi_Temple_On_The_Edge (9_7tCG8ivS4) - Heritage Journalism Documentary (Swarajya)'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/08_Swarajya_Maladevi_Temple_On_The_Edge_9_7tCG8ivS4.mp4" 'https://www.youtube.com/watch?v=9_7tCG8ivS4' || echo 'WARN: failed 9_7tCG8ivS4'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/08_Swarajya_Maladevi_Temple_On_The_Edge_9_7tCG8ivS4.mp4" || true

echo '[09/20] Downloading 09_TheTryst_Gyaraspur_Historical_Monuments (34tOXv7Q24I) - Gyaraspur Heritage Documentary (40K views)'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/09_TheTryst_Gyaraspur_Historical_Monuments_34tOXv7Q24I.mp4" 'https://www.youtube.com/watch?v=34tOXv7Q24I' || echo 'WARN: failed 34tOXv7Q24I'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/09_TheTryst_Gyaraspur_Historical_Monuments_34tOXv7Q24I.mp4" || true

echo '[10/20] Downloading 10_KushanMitra_The_Temple_In_The_Hill_Maladevi (OXnDdxnOOU8) - English Architectural Walkthrough'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/10_KushanMitra_The_Temple_In_The_Hill_Maladevi_OXnDdxnOOU8.mp4" 'https://www.youtube.com/watch?v=OXnDdxnOOU8' || echo 'WARN: failed OXnDdxnOOU8'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/10_KushanMitra_The_Temple_In_The_Hill_Maladevi_OXnDdxnOOU8.mp4" || true

echo '[11/20] Downloading 11_IndiaWithSaiDas_History_Pratihara_Maladevi (ERK61Ej-z5k) - Historical & Pratihara Architecture Overview'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/11_IndiaWithSaiDas_History_Pratihara_Maladevi_ERK61Ej-z5k.mp4" 'https://www.youtube.com/watch?v=ERK61Ej-z5k' || echo 'WARN: failed ERK61Ej-z5k'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/11_IndiaWithSaiDas_History_Pratihara_Maladevi_ERK61Ej-z5k.mp4" || true

echo '[12/20] Downloading 12_GhatakReporter_Vidisha_Local_News_Neglect (GItOmvfnE9w) - Local Press Report on Structural Neglect'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/12_GhatakReporter_Vidisha_Local_News_Neglect_GItOmvfnE9w.mp4" 'https://www.youtube.com/watch?v=GItOmvfnE9w' || echo 'WARN: failed GItOmvfnE9w'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/12_GhatakReporter_Vidisha_Local_News_Neglect_GItOmvfnE9w.mp4" || true

echo '[13/20] Downloading 13_SamayJagat_Gyaraspur_Local_Report_Maladevi (zdViPnyg9cQ) - Local News Report & Community Perspective'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/13_SamayJagat_Gyaraspur_Local_Report_Maladevi_zdViPnyg9cQ.mp4" 'https://www.youtube.com/watch?v=zdViPnyg9cQ' || echo 'WARN: failed zdViPnyg9cQ'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/13_SamayJagat_Gyaraspur_Local_Report_Maladevi_zdViPnyg9cQ.mp4" || true

echo '[14/20] Downloading 14_MeraBharatNews_Vidisha_Gyaraspur_Report (RBP5sPfmQE4) - Local News Report (Vidisha)'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/14_MeraBharatNews_Vidisha_Gyaraspur_Report_RBP5sPfmQE4.mp4" 'https://www.youtube.com/watch?v=RBP5sPfmQE4' || echo 'WARN: failed RBP5sPfmQE4'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/14_MeraBharatNews_Vidisha_Gyaraspur_Report_RBP5sPfmQE4.mp4" || true

echo '[15/20] Downloading 15_SatpuraUntoldTales_Entry_Prohibition_Report (AGlrotZ8TJM) - On-Site Report on Entry Closure / Ban'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/15_SatpuraUntoldTales_Entry_Prohibition_Report_AGlrotZ8TJM.mp4" 'https://www.youtube.com/watch?v=AGlrotZ8TJM' || echo 'WARN: failed AGlrotZ8TJM'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/15_SatpuraUntoldTales_Entry_Prohibition_Report_AGlrotZ8TJM.mp4" || true

echo '[16/20] Downloading 16_2026_04_AdityaPathak_Puratatva_RockCut_Walkthrough (25IROit88dY) - 2026 Expert On-Site Walkthrough'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/16_2026_04_AdityaPathak_Puratatva_RockCut_Walkthrough_25IROit88dY.mp4" 'https://www.youtube.com/watch?v=25IROit88dY' || echo 'WARN: failed 25IROit88dY'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/16_2026_04_AdityaPathak_Puratatva_RockCut_Walkthrough_25IROit88dY.mp4" || true

echo '[17/20] Downloading 17_2025_05_VillageInsight_Maladevi_Walkthrough (j_HjdXaPflo) - 2025 Detailed Hindi Walkthrough'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/17_2025_05_VillageInsight_Maladevi_Walkthrough_j_HjdXaPflo.mp4" 'https://www.youtube.com/watch?v=j_HjdXaPflo' || echo 'WARN: failed j_HjdXaPflo'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/17_2025_05_VillageInsight_Maladevi_Walkthrough_j_HjdXaPflo.mp4" || true

echo '[18/20] Downloading 18_2009_10_HiddenHeritage_Archival_Crumbling_Footage (eapOsO8omZE) - Archival 2009 Crumbling Footage'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/18_2009_10_HiddenHeritage_Archival_Crumbling_Footage_eapOsO8omZE.mp4" 'https://www.youtube.com/watch?v=eapOsO8omZE' || echo 'WARN: failed eapOsO8omZE'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/18_2009_10_HiddenHeritage_Archival_Crumbling_Footage_eapOsO8omZE.mp4" || true

echo '[19/20] Downloading 19_MPTourism_Official_Hidden_Jain_Heritage_Short (wvkwwMHhEYc) - Official MP Tourism Heritage Short'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/19_MPTourism_Official_Hidden_Jain_Heritage_Short_wvkwwMHhEYc.mp4" 'https://www.youtube.com/watch?v=wvkwwMHhEYc' || echo 'WARN: failed wvkwwMHhEYc'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/19_MPTourism_Official_Hidden_Jain_Heritage_Short_wvkwwMHhEYc.mp4" || true

echo '[20/20] Downloading 20_PuratatvaIndia_Gyaraspur_Maladevi_Short (Ej9zY5SiefU) - Puratatva India Cliffside Short'
yt-dlp -f 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b' --merge-output-format mp4 --max-filesize 150M -o "$OUT_DIR/20_PuratatvaIndia_Gyaraspur_Maladevi_Short_Ej9zY5SiefU.mp4" 'https://www.youtube.com/watch?v=Ej9zY5SiefU' || echo 'WARN: failed Ej9zY5SiefU'
ffprobe -v error -show_entries format=duration -show_entries stream=codec_name,width,height -of compact "$OUT_DIR/20_PuratatvaIndia_Gyaraspur_Maladevi_Short_Ej9zY5SiefU.mp4" || true


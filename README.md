# GitHub Pagesで公開する

このアプリは段階0の検証版です。PCで基本動作を確認済みですが、iPhone実機は未検証です。フローティングUI・高画質化設定はありません。設定／再生位置の保存などはまだありません。

## 一番簡単な配置方法

1. `VideoPlayer-iPhone-GitHubPages-0.0.4.zip` をPCで展開します。
2. GitHubでこのアプリ専用のリポジトリを作ります。
3. リポジトリの「Add file → Upload files」から、展開した中身をアップロードしてコミットします。ZIPそのものや外側のフォルダーではなく、`index.html` がリポジトリの一番上にある状態にしてください。`.nojekyll` も含めます。
4. 「Settings → Pages」を開きます。
5. 「Build and deployment」の「Source」で「Deploy from a branch」を選び、ブランチを `main`（実際にアップロードしたブランチ）、フォルダーを `/(root)` にして「Save」を押します。
6. GitHubが表示する公開URLをiPhoneのSafariで開きます。一般的な形式は `https://ユーザー名.github.io/リポジトリ名/` です。
7. Safariの共有メニューから「ホーム画面に追加」を選びます。

GitHubアカウントのプランに応じてPagesを利用できるリポジトリを選んでください。Node.jsのインストールやGitHub Actionsの自作は不要です。

公開するのはプレーヤーのファイルです。再生する動画はリポジトリに入れず、アプリを開いてからiPhone内のファイルを選びます。選択した動画をアップロードする処理はありません。

## 正しい配置

```text
リポジトリの一番上/
  index.html
  app.js
  core.js
  fullscreen.js
  gestures.js
  speed-overlay.js
  controls.js
  audio-volume.js
  style.css
  sw.js
  manifest.webmanifest
  icon.svg
  icon-180.png
  icon-192.png
  icon-512.png
  .nojekyll
  README.md
```

`dist/index.html` のような一段下の配置にすると、この手順の公開URLでは起動しません。GitHub向けZIPは最初から上の構成にしています。元の開発フォルダーを使う場合は `dist` の中身を一番上へ置きます。`.git` や `.openai` は不要です。

## 更新と実機確認

更新時は同じ場所へ新しいファイルをすべてコミットします。0.0.4では `controls.js` と `audio-volume.js` が追加されています。この2つと `sw.js` も必ず含めてください。自分でHTML／JS／CSSなどを変更するときは `sw.js` のキャッシュ名末尾のバージョンも更新します。

公開後、iPhoneのアプリを一度開いて新しいファイルを取得させ、再生を終えてアプリスイッチャーから完全に閉じ、もう一度ホーム画面のアイコンから起動してください。ヘルプに「検証版 0.0.4」と表示されれば更新済みです。古い画面のままなら、Safariで開いている同じアプリのタブも閉じてから、もう一度アプリを開き直してください。

動画を開いてから横向きにすると自動で全画面になります。縦向きへ戻すと自動全画面を解除します。端末の縦向きロックを解除して確認してください。映像をタップすると操作列が現れ、もう一度タップするとすぐ消えます。無操作でも2秒で消えます。再生／停止は操作列のボタンです。

左半分を上へスワイプで動画内音量を増やし、下で減らします。右半分では速度を調整します。左／右にiPhone音量表示風の縦バーを表示し、操作終了約0.9秒後に消します。左右へスワイプすると距離に応じた移動先が表示され、指を離すとスキップします。一度決まった操作方向は指を離すまで維持します。

iPhoneのシステム音量は変更せず、Web Audioで動画だけの音量を調整します。Web Audioを開始できなかった場合は本体ボタンを使ってください。iPhoneでの音量・音ズレ・Bluetooth出力・サスペンド後の復帰は実機確認が必要です。

初回はオンラインで起動し、ヘルプの「オフライン起動」の準備完了を確認してください。その後、縦横表示・動画再生・音量・速度・撮影・機内モードでの再起動をiPhoneで確認します。iPhoneで音量バーが無効な場合は本体ボタンを使います。

公開URLでの動作、iPhoneのGPU利用・HDR表示・実メモリ・起動速度・長時間再生は未検証です。公開作業はユーザーが実施します。

公式手順：[GitHub Pagesの公開元を設定する](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

# GitHub Pagesで公開する

このアプリは段階0の検証版です。PCで基本動作を確認済みですが、iPhone実機は未検証です。フローティングUI・高画質化設定はありません。設定／再生位置の保存などはまだありません。

## 一番簡単な配置方法

1. `VideoPlayer-iPhone-GitHubPages-0.0.1.zip` をPCで展開します。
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

更新時は同じ場所へ新しいファイルをコミットします。HTML／JS／CSSなどを変更するときは `sw.js` のキャッシュ名末尾のバージョンも更新してください。再生を終え、開いているアプリをすべて閉じてから開き直すと更新を適用できます。

初回はオンラインで起動し、ヘルプの「オフライン起動」の準備完了を確認してください。その後、縦横表示・動画再生・音量・速度・撮影・機内モードでの再起動をiPhoneで確認します。iPhoneで音量バーが無効な場合は本体ボタンを使います。

公開URLでの動作、iPhoneのGPU利用・HDR表示・実メモリ・起動速度・長時間再生は未検証です。公開作業はユーザーが実施します。

公式手順：[GitHub Pagesの公開元を設定する](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

# 公開（世界に公開）手順

このアプリは静的ファイル（HTML/CSS/JS）だけなので、**無料で全世界公開**できます。

## 方法A: Netlify（おすすめ・簡単）

1. `https://www.netlify.com/` にログイン
2. 「Add new site」→「Deploy manually」
3. このフォルダ（`train-alert-web`）の中身をドラッグ&ドロップ
4. 数十秒でURLが発行されます（世界中からアクセス可能）

## 方法B: GitHub Pages（GitHubを使う場合）

1. GitHubで新規リポジトリを作成（例: `train-alert-web`）
2. このフォルダの中身をリポジトリにアップロード
3. リポジトリ設定 → Pages → Branch を `main`（/root）に設定 → Save
4. 公開URLが表示されます（世界中からアクセス可能）

## 方法C: Vercel（静的サイト）

1. `https://vercel.com/` にログイン
2. 「New Project」→ リポジトリを選ぶ（またはImportなしでStatic Deploy）
3. Framework presetは未指定でOK（Static）
4. デプロイするとURLが発行されます

## iPhoneでの使い方（公開後）

- Safariで公開URLを開く
- 共有ボタン → 「ホーム画面に追加」
- 位置情報と通知を許可

## 注意（重要）

- iOS Safariの仕様で、Webアプリはバックグラウンド中の位置更新が制限されることがあります。
- 駅名検索はOpenStreetMapのNominatimを利用しています。大量アクセスが必要な場合は独自のジオコーディング手段（有料API等）へ移行してください。

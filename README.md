# オンライン試験システム

GitHub Pagesではなく、Render Static Siteで公開するフロントエンドです。

## Render設定
- Branch: `main`
- Root Directory: 空欄
- Build Command: 空欄
- Publish Directory: `.`

## ファイル
- `index.html`: ポータル画面
- `styles.css`: 共通デザイン
- `app.js`: 初期画面の動作

## 開発メモ
現在は画面の土台のみです。複数利用者の認証、試験データの保存、採点、結果公開にはバックエンドとデータベースの設計が必要です。秘密鍵やサービスロールキーをブラウザー側のコードに置かないでください。

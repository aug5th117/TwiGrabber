<p align="right">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <strong>日本語</strong>
</p>

<p align="center">
  <img src="src-tauri/icons/128x128.png" width="96" height="96" alt="TwiGrabber のアプリアイコン">
</p>

<h1 align="center">TwiGrabber</h1>

<p align="center"><strong>X の画像・動画・GIF をまとめて保存できるポータブルアプリ。</strong></p>

Windows 11 x64 で、ユーザーのタイムライン、ブックマーク、いいねをスキャンし、投稿年月やメディアの種類で絞り込んでダウンロードできます。

## クイックスタート

1. [Releases](https://github.com/aug5th117/TwiGrabber/releases) から、ファイル名が `-portable.zip` で終わる Windows x64 版をダウンロードします。書き込み可能な新しいフォルダーに展開し、`TwiGrabber.exe` をダブルクリックします。ポータブル版には aria2 と FFmpeg が同梱され、Windows 11 に含まれる WebView2 Runtime を使用します。GitHub の **Source code (zip)** は[ソースからビルドする](#ソースからポータブル版をビルドする)ためのファイルです。
2. 初回起動時の表示言語は英語です。**Settings → Language** で日本語または簡体字中国語に切り替えられます。
3. サイドバーで「Cookie をインポート」を選び、自分の X セッションの `auth_token` と `ct0` を入力して「ログインを確認」を選びます。新しく展開したフォルダーでは未ログインの状態から始まります。
4. ファイルは `TwiGrabber.exe` と同じ場所にある `downloads` フォルダーに保存されます。初回起動時はプロキシとシステムプロキシの両方がオフで、手動入力欄は空です。必要に応じて「設定 → プロキシ」で設定してください。

## スキャンとダウンロード

| 対象 | 使い方 |
| --- | --- |
| Media、Posts | `@ユーザー名` または `x.com` や `twitter.com` のプロフィール URL を入力し、対象ユーザーを検索してからスキャンします。通常のポスト、返信、引用ポストで対象ユーザー本人が添付したメディアを収集します。リポストや、引用元のポストに含まれる他のユーザーのメディアは対象外です。 |
| Bookmarks、Likes | ログイン中のアカウントのブックマークやいいねをスキャンします。 |

- スキャン後に投稿年月とメディアの種類で絞り込めます。メディアがある月はすべて選択済みで、年ごとのグループは折りたたまれています。スキャンを手動で停止した場合や、レート制限、セッションの期限切れ、リクエストエラーで中断した場合も、取得済みの結果は残ります。
- サムネイルから元のポストを開いたり、個別にダウンロードしたりできます。一括ダウンロードの前に、最初のファイル名をプレビューできます。「設定 → ダウンロード」でサブフォルダーとファイル名のテンプレートを変更できます。サブフォルダーのテンプレートを空欄にすると、`downloads` に直接保存されます。
- 画像は元の画像を優先し、通常の動画は音声トラックを含む高画質の MP4 を優先します。X のアニメーションは既定で GIF に変換されます。変換をオフにした場合や変換に失敗した場合は、元の MP4 が保存されます。
- サイドバーの「ダウンロード」から進捗と履歴を確認できます。一括ダウンロードごとに、保存されたファイルの数とサイズ、投稿日の範囲、結果が記録されます。履歴を削除しても、ダウンロード済みのファイルは残ります。

非公開アカウントのポストは、ログイン中のアカウントに閲覧権限がある場合に取得できます。スキャン範囲は X の取得先、レート制限、閲覧できる投稿履歴によって変わります。画面には実際に取得できた投稿日の範囲が表示されます。

## ポータブル版のデータと更新

| 保存場所 | 内容 |
| --- | --- |
| `downloads/` | ダウンロード済みのメディアとダウンロード途中の一時ファイル。 |
| `data/` | 設定、検索履歴、SQLite のダウンロード履歴、Windows DPAPI で暗号化されたログイン情報。 |
| `data/runtime-cache/` | WebView2 のユーザーデータ、サムネイルキャッシュ、実行時の一時ファイル。通常終了時に削除され、異常終了で残ったデータは次回起動時に削除されます。 |

データは展開先のフォルダーごとに保存されます。新しいフォルダーの検索履歴とダウンロード履歴は空です。更新するときはアプリを終了し、既存の `data/` と `downloads/` を残したままプログラムファイルを入れ替えてください。同じ Windows ユーザーで使う場合は、フォルダーごと移動できます。PC や Windows ユーザーが変わった場合は、Cookie を再インポートしてください。

アプリを共有するときは、元のポータブル ZIP または新しく展開したコピーを使用してください。使用済みのフォルダーにはログイン情報や履歴が含まれている場合があります。

## ローカル開発

Windows 11 x64、Node.js 22.13 以降、pnpm 11.25.0、Rust 1.94 以降（x64 MSVC ツールチェーン）、Visual Studio C++ Build Tools、Windows SDK、WebView2 Runtime が必要です。

ソースを変更する場合は、コマンドプロンプトでリポジトリをクローンし、ロックファイルに従って依存パッケージをインストールします。ソース ZIP をダウンロードした場合は、展開先のフォルダーで `pnpm.cmd install --frozen-lockfile` から実行してください。Git のメタデータがあるフォルダーでは、依存パッケージのインストール時に Git フックが設定されます。

```cmd
git clone https://github.com/aug5th117/TwiGrabber.git
cd TwiGrabber
pnpm.cmd install --frozen-lockfile
dev.cmd
```

`dev.cmd` は Visual Studio C++ Build Tools を探し、必要に応じて Codex に付属する pnpm を使用します。デスクトップ版の起動時やビルド時には、バージョンを固定した aria2 と FFmpeg を準備し、SHA-256 ハッシュを検証します。準備スクリプトの初回実行には GitHub への接続が必要です。フロントエンドだけをビルドするには `pnpm.cmd run build` を実行してください。

### ソースからポータブル版をビルドする

依存パッケージのインストール後、**x64 Native Tools Command Prompt for VS** を開き、プロジェクトのフォルダーに移動します。

```cmd
pnpm.cmd tauri build --no-bundle
```

同梱プログラム用のビルド資料のダウンロードが失敗またはタイムアウトした場合は、ビルドを再実行するか、[Releases](https://github.com/aug5th117/TwiGrabber/releases) から同じバージョンの `-sources.zip` をダウンロードしてください。ZIP を展開せずにプロジェクト直下の `target/sidecars/` に置き、ビルドを再実行します。スクリプトは各実行ファイルとライセンスファイルの SHA-256 を検証します。

ビルド出力から次のファイルを空の `TwiGrabber` フォルダーにコピーし、そのフォルダーを ZIP に圧縮します。既定の出力先は `src-tauri/target/release/` です。`CARGO_TARGET_DIR` を設定している場合は、ビルド時に表示された実行ファイルのパスを確認してください。

```text
TwiGrabber/
├── TwiGrabber.exe
├── aria2c.exe
├── ffmpeg.exe
└── licenses/
```

`data/` と `downloads/` は必要に応じてアプリが作成します。ソースリポジトリではロックファイルと準備スクリプトでビルドを再現できます。ポータブル ZIP とダウンロードされたサードパーティーの実行ファイルは、ローカルのビルド成果物です。

初回ビルドを確認するには、新しくクローンしたフォルダー、またはソース ZIP を展開した直後のフォルダーで、依存パッケージのインストールとビルドを行います。作成したポータブル ZIP を別の空のフォルダーに展開し、そこから `TwiGrabber.exe` を起動してください。

## ソースコードとライセンス

TwiGrabber は MiningCattiva の x-spider v2.2.2（コミット `f880740439fcd215248854cddb185583c543b35b`）をベースにしています。2026 年 12 月の変更には、Tauri 2 への移行、スキャン、ダウンロード履歴、ポータブル版のデータ保存に関する更新が含まれます。プロジェクトのライセンスは GPL-3.0-only です。[プロジェクトのライセンスと上流の著作権表示](LICENSE) · [上流の v2.2.2](https://github.com/MiningCattiva/x-spider/releases/tag/v2.2.2)

- TwiGrabber は aria2 `1.37.0` を Windows x64 用にビルドし、Windows TLS と WebSocket 経由の JSON-RPC を使用します。[aria2 のソースコード](https://github.com/aria2/aria2/releases/tag/release-1.37.0) · [aria2 のライセンス表示](docs/aria2-notice.txt)
- TwiGrabber はローカルの MP4 を GIF に変換するため、リビジョン `0cad0744d7` から LGPL v3 以降の条件で FFmpeg をビルドします。[FFmpeg のソースコード](https://github.com/FFmpeg/FFmpeg/tree/0cad0744d7) · [FFmpeg のライセンス表示](docs/ffmpeg-notice.txt)
- アプリアイコンには Twitter の鳥の図案を加工して使用しています。[アイコンのライセンス](docs/twitter-bird-license.txt)

[Releases](https://github.com/aug5th117/TwiGrabber/releases) の同じバージョンの `-sources.zip` には、アプリと同梱プログラムの対応ソースコード、ビルド手順、依存パッケージの資料が含まれます。ポータブル ZIP の `licenses/` にライセンスと著作権表示を収録しています。[aria2 のライセンス](https://github.com/aria2/aria2/blob/release-1.37.0/COPYING) · [FFmpeg のライセンス情報](https://ffmpeg.org/legal.html)

## 開発者向けドキュメント

- [アーキテクチャとファイル一覧（簡体字中国語）](docs/architecture.md)
- [UI ガイドライン（簡体字中国語）](docs/ui-guidelines.md)

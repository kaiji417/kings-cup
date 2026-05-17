# King's Cup

キングスカップのモバイルアプリ（React + Capacitor）

## 残タスク

### リリース前（必須）
- [ ] 効果音を `public/sounds/` に配置（card-flip.mp3, king.mp3, king-final.mp3）
- [ ] アプリアイコン作成（512x512 PNG）
- [ ] Feature Graphic作成（1024x500 PNG）
- [x] プライバシーポリシーページ作成 ([PRIVACY_POLICY.md](./PRIVACY_POLICY.md) 作成済み)
- [x] サポートページ作成 ([SUPPORT.md](./SUPPORT.md) 作成済み)
- [ ] Google Play Console 本人確認完了を待つ
- [ ] Google Play Consoleでアプリ作成 → ストア掲載情報入力 → .aabアップロード → 審査提出
- [ ] `DEBUG_UNLOCK = false` になっていることを確認（src/App.jsx）

### リリース前（推奨）
- [ ] エミュレータでスクリーンショット撮影（4枚: 初期画面、カード表示、ゲームオーバー、設定モーダル）
- [ ] Google Play Consoleで英語版のストア掲載情報を追加

### リリース後
- [ ] AdMob登録 → 広告ユニットID取得 → プレースホルダーを実広告に差し替え
- [ ] cordova-plugin-purchase インストール → 課金テスト
- [ ] Google Play Consoleでアプリ内アイテム「kingscup_full_version」を作成
- [ ] iOS版リリース（Apple Developer Program $99/年 登録後）

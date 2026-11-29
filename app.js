// 初期ポータル。認証・試験データ連携はバックエンド選定後に実装します。
document.querySelectorAll('.portal-card').forEach((card) => {
  card.addEventListener('click', (event) => {
    event.preventDefault();
    const message = document.getElementById('notice-message');
    const destination = card.getAttribute('href');
    const messages = {
      '#examine': '受験機能は次の開発段階で実装します。',
      '#create': '試験作成機能は次の開発段階で実装します。',
      '#manage': '管理・結果確認機能は次の開発段階で実装します。'
    };
    message.textContent = messages[destination] || 'この機能は準備中です。';
  });
});
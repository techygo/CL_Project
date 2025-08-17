
document.addEventListener('DOMContentLoaded', () => {
  const postContainer = document.getElementById('PostDetail');
  const backButton = document.getElementById('backToMain');
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');

  // 메인으로 버튼 클릭 시 이동
  if (backButton) {
    backButton.addEventListener('click', () => {
        window.location.href = '/announcements';
    })
  }

  if (!id) {
    postContainer.innerHTML = `<p>게시글을 찾을 수 없습니다.</p>`;
    return;
  }

  fetch(`/announcements/${id}`)
    .then(res => res.ok ? res.json() : Promise.reject("Not Found"))
    .then(post => {
	  const date = post.createdAt ? post.createdAt.substring(0, 10) : '-';
	  
      postContainer.innerHTML = `
        <div id="number">No. ${post.id}</div>
        <div id="title">Title: ${escapeHtml(post.title)}</div>
        <div id="writer">ID: ${escapeHtml(post.writer)}</div> 
        <div id="date">Date: ${date}</div> 
        <div id="views">View Count: ${post.viewCount}</div>
        <div id="content">Contents<div class="content-box">${escapeHtml(post.content)}</div></div>
      `;
    })
    .catch(() => {
      postContainer.innerHTML = `<p>게시글을 찾을 수 없습니다.</p>`;
    });
	
  // HTML 태그 삽입 방지 함수
  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }
});
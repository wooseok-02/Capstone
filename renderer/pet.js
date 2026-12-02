const pet = document.getElementById('pet');
const tip = document.getElementById('pet-tip');
let drag = null;
let tipTimer = null;

function showMessage(message, duration = 2600) {
  tip.textContent = message;
  tip.classList.add('visible');
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => tip.classList.remove('visible'), duration);
}

pet.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  drag = { x: event.screenX, y: event.screenY, moved: false };
  pet.setPointerCapture(event.pointerId);
});

pet.addEventListener('pointermove', (event) => {
  if (!drag) return;
  const dx = event.screenX - drag.x;
  const dy = event.screenY - drag.y;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
  if (drag.moved && (dx || dy)) {
    pet.classList.add('dragging');
    window.koko?.movePet(dx, dy);
  }
  drag.x = event.screenX;
  drag.y = event.screenY;
});

pet.addEventListener('pointerup', (event) => {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  pet.classList.remove('dragging');
  if (pet.hasPointerCapture(event.pointerId)) pet.releasePointerCapture(event.pointerId);
  if (!moved) window.koko?.openEntry().catch(() => showMessage('창을 열지 못했어요. 다시 시도해 주세요.'));
});

pet.addEventListener('pointercancel', () => { drag = null; pet.classList.remove('dragging'); });
pet.addEventListener('contextmenu', (event) => { event.preventDefault(); window.koko?.showPetMenu(); });
window.koko?.onPetMessage((message) => showMessage(message));
setTimeout(() => showMessage('저를 눌러주세요!', 3500), 600);

// v0.7: A separate actionable pet balloon, shown only for new upload-linked server notifications.
let activeNoticeId=null;
const noticeBox=document.getElementById('pet-notification');
window.koko?.onPetNotification?.(item=>{
  if(!item?.id)return;
  activeNoticeId=item.id;
  document.getElementById('pet-notice-title').textContent=item.title||'관련 기록을 발견했어요';
  document.getElementById('pet-notice-desc').textContent=item.description||'현재 업로드한 문서와 비슷한 기록이 있어요.';
  noticeBox.hidden=false;
});
document.getElementById('pet-notice-close').onclick=event=>{event.stopPropagation();noticeBox.hidden=true;activeNoticeId=null;};
document.getElementById('pet-notice-open').onclick=async event=>{
  event.stopPropagation();if(!activeNoticeId)return;
  const id=activeNoticeId;
  try{await window.koko.petNotificationOpen(id);noticeBox.hidden=true;activeNoticeId=null;}
  catch(e){showMessage('알림 상세를 열지 못했어요.',3200)}
};

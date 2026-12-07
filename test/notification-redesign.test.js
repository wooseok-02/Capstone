'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
test('redesigned KOKO notifications use existing app palette and do not use old charcoal override',()=>{
 const css=read('renderer/notification-ui.css');
 assert.match(css,/--kn-card:var\(--koko-card\)/);
 assert.match(css,/--kn-page:var\(--koko-bg\)/);
 assert.doesNotMatch(css,/background:#202020/);
 assert.match(css,/--kn-accent:#91c9ff/);
 assert.match(css,/koko-evidence-grid/);
});
test('notification detail is route-responsive, side list hidden on small windows',()=>{
 const css=read('renderer/notification-ui.css');
 assert.match(css,/@media\(max-width:1179px\)/);
 assert.match(css,/\.koko-detail-sidebar\s*\{display:none\}/);
 assert.match(css,/@media\(max-width:730px\)/);
 assert.match(css,/\.koko-evidence-grid\s*\{grid-template-columns:1fr\}/);
});
test('detail groups evidence by document and source card contains only information',()=>{
 const pages=read('src/workspace/Pages.tsx');
 assert.match(pages,/className="koko-evidence-grid"/);
 assert.match(pages,/className="koko-source-name"/);
 assert.match(pages,/className="koko-source-path"/);
 assert.match(pages,/className="koko-related-actions"/);
});
test('no desktop pet image appears at top left of KOKO workspace',()=>{
 const src=read('src/Workspace.tsx');
 assert.doesNotMatch(src,/<img src=\{icon\}/);
 assert.match(src,/<b>KOKO<\/b>/);
});
test('offline notification demo entry keeps default demo unchanged',()=>{
 const pkg=JSON.parse(read('package.json'));
 assert.match(pkg.scripts['demo:notifications'],/koko-notification-preview/);
 assert.match(pkg.scripts.demo,/koko-ui-demo/);
 assert.match(read('main.ts'),/notificationPreview: DEMO_MODE && process\.argv\.includes/);
 assert.match(read('src/workspace/useWorkspaceModel.ts'),/mode\.notificationPreview/);
});
test('offline browser demo includes 83 notifications and correct page group controls',()=>{
 const html=read('preview/KOKO_알림UI_브라우저데모.html');
 assert.match(html,/length:83/);
 assert.match(html,/function gotoPage/);
 assert.match(html,/function toggleAccordion/);
 assert.match(html,/시연용 예시/);
});

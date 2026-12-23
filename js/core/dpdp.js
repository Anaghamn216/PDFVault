
/* ===== DPDP Act notice + PWA registration ===== */
var DPDP_CONFIG = {
  /* Educational / experimental project. Add a contact email below if you wish. */
  fiduciary: 'Anagha M N (designer of this educational, non-commercial app, built with the help of Claude)',
  contactName: 'Not applicable &mdash; this app collects no personal data and has no server',
  contactEmail: '',
  noticeVersion: '1.1'
};
(function(){
  var KEY='pdfvault.dpdp.ack.v'+DPDP_CONFIG.noticeVersion, ov, last;
  function get(){try{return localStorage.getItem(KEY)}catch(e){return null}}
  function set(){try{localStorage.setItem(KEY,new Date().toISOString())}catch(e){}}
  function init(){
    ov=document.getElementById('dpdp-overlay');
    var email=DPDP_CONFIG.contactEmail?'<a href="mailto:'+DPDP_CONFIG.contactEmail+'" style="text-decoration:underline">'+DPDP_CONFIG.contactEmail+'</a>':'';
    document.getElementById('dpdp-fid').innerHTML='<strong>Data Fiduciary:</strong> '+DPDP_CONFIG.fiduciary+'<br><strong>Contact:</strong> '+DPDP_CONFIG.contactName+(email?' &middot; '+email:'');
    document.getElementById('dpdp-ok').addEventListener('click',function(){set();close()});
    ov.addEventListener('keydown',function(e){
      if(e.key==='Tab'){e.preventDefault();document.getElementById('dpdp-ok').focus()}
      if(e.key==='Escape'&&get())close();
    });
    if(!get())open();
  }
  function open(){last=document.activeElement;ov.classList.add('open');document.getElementById('dpdp-ok').focus()}
  function close(){ov.classList.remove('open');if(last&&last.focus)last.focus()}
  window.openDpdpNotice=open;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  if('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
    window.addEventListener('load',function(){navigator.serviceWorker.register('sw.js').catch(function(){})});
  }
})();

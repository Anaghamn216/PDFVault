'use strict';
RUNNERS['unlock-pdf'] = async function () {
    const f = F0(), pwd = $('opt-unlock-pwd').value;
    let plain = null;
    try { plain = await PDFDocument.load(f.buffer.slice(0)); } catch (e) { if (!/encrypt/i.test(e.message || '')) throw e; }
    if (plain) { // not encrypted at all
      completeJob(await plain.save(), pdfName('_unlocked'), 'application/pdf', 'This PDF had no password. A clean copy was saved.');
      return;
    }
    let pdf;
    try { pdf = await safeLoadPdfJs(f.buffer, pwd || undefined); }
    catch (e) { if (e && e.name === 'PasswordException') throw new Error(pwd ? 'That password is incorrect.' : 'This PDF needs a password — enter it and try again.'); throw e; }
    const out = await rasterRebuild(pdf, { quality: 0.92, scale: 2, progressLabel: 'Unlocking' });
    completeJob(await out.save(), pdfName('_unlocked'), 'application/pdf', 'Removed the password and restrictions (pages rebuilt, text kept searchable).');
};


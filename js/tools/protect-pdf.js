'use strict';
RUNNERS['protect-pdf'] = async function () {
    const pwd = $('opt-protect-pwd').value;
    if (!pwd) throw new Error('Enter a password first.');
    if (pwd !== $('opt-protect-pwd2').value) throw new Error('The two passwords do not match.');
    const doc = await PDFLibEnc.PDFDocument.load(F0().buffer.slice(0));
    updateProgress(50, 'Encrypting…');
    await doc.encrypt({
      userPassword: pwd, ownerPassword: pwd + '·owner·' + Math.random().toString(36).slice(2, 10),
      permissions: { printing: $('opt-protect-print').checked ? 'highResolution' : false, copying: $('opt-protect-copy').checked, modifying: $('opt-protect-edit').checked, annotating: $('opt-protect-edit').checked, fillingForms: $('opt-protect-edit').checked, contentAccessibility: true, documentAssembly: $('opt-protect-edit').checked },
    });
    completeJob(await doc.save(), pdfName('_protected'), 'application/pdf', 'Encrypted the PDF — it now asks for the password to open.');
};


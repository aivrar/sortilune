describe('Phase 7 portable receipts', () => {
  it('verifies an intact receipt and identifies changed content in Beacon', async () => {
    await browser.url('/');
    await $('.shell').waitForDisplayed();
    await $('.rail-item[data-destination="beacon"]').click();
    await expect($('.chamber-title-big')).toHaveText('The Beacon');
    await $('button=Verify an entry').click();

    const source = await browser.execute(async () => {
      const { createReceipt } = await import('/receipts/receipt.ts');
      return JSON.stringify(await createReceipt({
        sourceKind: 'archive-record',
        sourceId: 'ui-receipt-example',
        title: 'A portable moon result',
        content: { chamber: 'oracle', summary: 'Albedo', number: 7 },
      }), null, 2);
    });
    const input = $('.beacon-verify textarea');
    await input.setValue(source);
    await $('[data-action="verify-entry"]').click();
    await expect($('.receipt-verification')).toHaveText(expect.stringContaining('Receipt is intact'));
    await browser.pause(700);
    await browser.saveScreenshot('docs/phase7/screenshots/beacon-receipt-verification.png');

    const changed = JSON.parse(source);
    changed.content.number = 8;
    await input.setValue(JSON.stringify(changed));
    await $('[data-action="verify-entry"]').click();
    await expect($('.receipt-verification')).toHaveText(expect.stringContaining('Receipt content changed'));
  });
});

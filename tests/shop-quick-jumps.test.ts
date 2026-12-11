import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

test('the shop action bar renders only the three workspace links in every language',()=>{
  const script=`
    import assert from 'node:assert/strict';
    import React from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import {parseHTML} from 'linkedom';
    import {LanguageProvider} from './src/app/language-context.tsx';
    import ShopBuilder from './src/app/shop/shop-builder.tsx';
    import {translations} from './src/app/translations.ts';

    for(const language of ['en','fr','es','ar']){
      const label=message=>language==='en'?message:translations[message][language];
      const html=renderToStaticMarkup(React.createElement(LanguageProvider,
        {initialLanguage:language},React.createElement(ShopBuilder)));
      const {document}=parseHTML(html);
      const nav=document.querySelector('nav[aria-label="'+label('Seller Workspace')+'"]');
      assert.ok(nav,language);
      const links=Array.from(nav.querySelectorAll('a, button'),item=>[item.getAttribute('href'),item.textContent]);
      assert.deepEqual(links,[
        ['/shop',label('Products & Preview')],
        ['/settings',label('Store & Payment Settings →')],
        ['/studio',label('Creator Studio')],
      ],language);
    }
  `;
  const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:60000});
  assert.equal(result.status,0,result.stderr||result.stdout);
});

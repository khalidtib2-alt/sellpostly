import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';

test('shop navigation requires confirmed ownership and returns to the active catalog',()=>{
  const script=`
    import assert from 'node:assert/strict';
    import React,{act} from 'react';
    import {createRoot} from 'react-dom/client';
    import {parseHTML} from 'linkedom';
    import {LanguageProvider} from './src/app/language-context.tsx';
    import OwnerShopNav from './src/app/shop/owner-shop-nav.tsx';

    const {window}=parseHTML('<html><body><div id="root"></div></body></html>');
    globalThis.window=window;
    globalThis.document=window.document;
    globalThis.IS_REACT_ACT_ENVIRONMENT=true;

    const primary={shopId:'primary-id',shopMode:'personal',storeMode:'general'};
    const niche={shopId:'niche-id',shopMode:'affiliate',storeMode:'niche'};

    async function render(credentials,language,shop){
      globalThis.localStorage={getItem:key=>({
        'sellpostly-language':language,
        'sellpostly-free-shop-key':credentials,
      }[key]??null)};
      let checked=false;
      globalThis.fetch=async (url,options)=>{
        assert.equal(url,'/api/shops');
        assert.equal(options.cache,'no-store');
        assert.equal(options.headers['x-shop-key'],credentials||'');
        checked=true;
        if(!credentials)return Response.json({}, {status:401});
        const shops=credentials==='owner'?[primary,niche]:[{...primary,shopId:'another-shop'}];
        return Response.json({shops});
      };
      const root=createRoot(document.getElementById('root'));
      await act(async()=>root.render(React.createElement(LanguageProvider,null,React.createElement(OwnerShopNav,shop))));
      assert.equal(checked,true);
      const nav=document.querySelector('nav');
      const links=nav&&Array.from(nav.querySelectorAll('a'),link=>[link.getAttribute('href'),link.textContent]);
      await act(async()=>root.unmount());
      return links;
    }

    assert.equal(await render(null,'en',primary),null);
    assert.equal(await render('other-seller','en',primary),null);
    assert.deepEqual(await render('owner','en',primary),[
      ['/shop?mode=personal','←Back to Shop Builder'],['/dashboard','Dashboard'],
    ]);
    assert.deepEqual(await render('owner','ar',niche),[
      ['/shop?shopId=niche-id','→العودة إلى محرّر المتجر'],['/dashboard','لوحة التحكم'],
    ]);
    assert.equal(document.documentElement.dir,'rtl');
  `;
  const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',script],{encoding:'utf8',timeout:60000});
  assert.equal(result.status,0,result.stderr||result.stdout);
});

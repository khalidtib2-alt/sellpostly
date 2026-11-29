import type {Shop} from './shop-data';
import {cartLineName,type CartLine} from './cart-data';
import {stableAmount} from './crypto-data';
import {directPrice,directTotal} from './direct-prices';

function codPriceText(value:string){
 const legacy=stableAmount(value);
 return legacy&&!legacy.coin?legacy.amount+' USD':value;
}
export function codPrice(value:string){
 const price=directPrice(codPriceText(value));
 return price&&!['USDC','USDT'].includes(price.currency)?price:null;
}
export function codTotal(lines:CartLine[]){
 if(!lines.every(({product})=>codPrice(product.price)))return null;
 const total=directTotal(lines.map(({product,quantity})=>({product:{...product,price:codPriceText(product.price)},quantity})));
 return total&&{...total,displayAmount:total.amount.replace(/\.?0+$/,'')};
}
export function codMessage(shop:Shop,lines:CartLine[],buyer:{name:string;phone:string;address:string},labels:{heading:string;buyer:string;phone:string;address:string;total:string;confirm:string}){
 const total=codTotal(lines);
 return [labels.heading,shop.name,...lines.map(line=>cartLineName(line)+' × '+line.quantity+' — '+line.product.price),labels.total+': '+(total?total.displayAmount+' '+total.currency:labels.confirm),labels.buyer+': '+buyer.name,labels.phone+': '+buyer.phone,labels.address+': '+buyer.address].join('\n');
}

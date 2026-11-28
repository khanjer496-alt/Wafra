import { Platform } from 'react-native';

import { configuredPublicUrl } from '@/lib/public-links';

/** Fast-path identities that do not need a Brandfetch name search. */
interface VerifiedMerchantIdentity {
  readonly canonicalName: string;
  readonly domain: string;
  /**
   * A fixed official image, used where Brandfetch has another company's logo
   * or none for the brand's domain: the brand's own App Store icon. Only hosts
   * in LOGO_IMAGE_HOSTS are ever drawn.
   */
  readonly logoUrl?: string;
}

// The brands people in the UAE and Saudi Arabia pay most, each checked by eye
// (docs/1.0.2-logo-review.md). Domains are the brands' primary sites. Keep
// aliases exact, lowercase and single-spaced, as merchantBrandCandidate leaves
// them: a substring such as "Nesto Plumbing" is not evidence of the retail chain.
// An App Store icon is the artwork URL of the brand's own app, fixed here and
// checked by eye; the App Store search (appStoreSearchUrl) never supplies artwork.
type ReviewedMerchant = VerifiedMerchantIdentity & {
  readonly aliases: readonly string[];
  /** Only for users in these countries: the name is another business elsewhere. */
  readonly countries?: readonly string[];
};

const MERCHANTS: readonly ReviewedMerchant[] = [
  // Delivery, rides and payments
  { canonicalName: 'Talabat', domain: 'talabat.com', aliases: ['talabat', 'talabat.com', 'talabat mart', 'talabat food', 'talabat pro'] },
  // keeta.com on Brandfetch is another company; this is Keeta's own app (App Store 1662451643).
  { canonicalName: 'Keeta', domain: 'keeta-global.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/3c/3b/09/3c3b09d2-674a-7e37-1814-e9a145fe8231/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['keeta', 'keeta food', 'keeta delivery'] },
  { canonicalName: 'Deliveroo', domain: 'deliveroo.co.uk', aliases: ['deliveroo', 'deliveroo.ae', 'roofoods'] },
  { canonicalName: 'Careem', domain: 'careem.com', aliases: ['careem', 'careem ride', 'careem rides', 'careem food', 'careem now', 'careem quik', 'careem plus', 'careem pay', 'careem hala', 'careem bike', 'careem networks'] },
  { canonicalName: 'Uber', domain: 'uber.com', aliases: ['uber', 'uber trip', 'uber *trip', 'uber eats', 'uber *eats', 'ubereats', 'uber bv', 'uber b.v.'] },
  { canonicalName: 'noon', domain: 'noon.com', aliases: ['noon', 'noon.com', 'noon minutes', 'noon food', 'noon daily', 'noon e commerce', 'noon ecommerce', 'noon payments', 'noon one'] },
  { canonicalName: 'Amazon', domain: 'amazon.com', aliases: ['amazon', 'amazon.ae', 'amazon.com', 'amazon.sa', 'amazon prime', 'amzn mktp', 'amazon marketplace', 'amazon mktplace',
    'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.es', 'amazon.it', 'amazon.nl', 'amazon.in', 'amazon.eg', 'amazon.com.tr', 'amazon.com.br',
    'amazon.com.mx', 'amazon.ca', 'amazon.sg', 'amazon.com.au', 'amzn', 'amzn mktplace', 'amazon.co.uk marketplace'] },
  { canonicalName: 'Prime Video', domain: 'primevideo.com', aliases: ['prime video', 'primevideo.com', 'amazon prime video'] },
  { canonicalName: 'InstaShop', domain: 'instashop.com', aliases: ['instashop', 'instashop.com', 'instashop dmcc'] },
  { canonicalName: 'Smiles', domain: 'smiles.ae', aliases: ['smiles', 'smiles by etisalat', 'smiles by e&'] },
  { canonicalName: 'HungerStation', domain: 'hungerstation.com', aliases: ['hungerstation', 'hunger station'] },
  // jahez.com on Brandfetch is a review-site badge; this is Jahez's own app (App Store 1137352156).
  { canonicalName: 'Jahez', domain: 'jahez.net',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/ec/39/61/ec396136-f4bb-da9d-8453-1fe6e45f57c4/AppIcon-0-0-1x_U007epad-0-1-0-85-220.png/256x256bb.jpg',
    aliases: ['jahez'] },
  { canonicalName: 'Mrsool', domain: 'mrsool.co', aliases: ['mrsool'] },
  { canonicalName: 'Tabby', domain: 'tabby.ai', aliases: ['tabby', 'tabby.ai', 'tabby fz llc'] },
  { canonicalName: 'Tamara', domain: 'tamara.co', aliases: ['tamara.co'] },
  { canonicalName: 'PayPal', domain: 'paypal.com', aliases: ['paypal', 'paypal.com'] },

  // Groceries and hypermarkets
  { canonicalName: 'Carrefour', domain: 'carrefour.com', aliases: ['carrefour', 'carrefour hypermarket', 'carrefour market', 'carrefour city', 'carrefour express', 'maf carrefour', 'carrefouruae', 'carrefour.com'] },
  // Brandfetch has no logo for luluhypermarket.com (App Store 6739010114).
  { canonicalName: 'LuLu', domain: 'luluhypermarket.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/48/13/e6/4813e696-ff10-4dbd-baf5-89174f2cfb02/AppIcon-0-1x_U007epad-0-1-85-220-0.png/256x256bb.jpg',
    aliases: ['lulu', 'lulu hypermarket', 'lulu supermarket', 'lulu express', 'lulu center', 'lulu centre', 'lulu hyper market', 'lulu fresh market'] },
  { canonicalName: 'Spinneys', domain: 'spinneys.com', aliases: ['spinneys', 'spinneys food'] },
  { canonicalName: 'Waitrose', domain: 'waitrose.com', aliases: ['waitrose', 'waitrose & partners', 'waitrose and partners'] },
  { canonicalName: 'Union Coop', domain: 'unioncoop.ae', aliases: ['union coop', 'union co-op', 'union co op', 'union cooperative society', 'union co-operative society', 'union co operative society'] },
  { canonicalName: 'Choithrams', domain: 'choithrams.com', aliases: ['choithrams', 'choithrams supermarket'] },
  { canonicalName: 'Nesto', domain: 'nestogroup.com', aliases: ['nesto', 'nesto hypermarket', 'nesto supermarket'] },
  { canonicalName: 'Grandiose', domain: 'grandiose.ae', aliases: ['grandiose', 'grandiose supermarket'] },
  { canonicalName: 'Al Maya', domain: 'almaya.ae', aliases: ['al maya', 'almaya', 'al maya supermarket', 'al maya group'] },
  { canonicalName: 'Viva', domain: 'vivasupermarket.com', aliases: ['viva supermarket'] },
  { canonicalName: 'Kibsons', domain: 'kibsons.com', aliases: ['kibsons', 'kibsons international'] },
  // Brandfetch has no logo for adcoop.com (App Store 6737814499).
  { canonicalName: 'Abu Dhabi Coop', domain: 'adcoop.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/1f/a9/09/1fa909b0-8670-c6c1-b4e0-24743f784196/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['adcoop', 'abu dhabi coop', 'abu dhabi co-op', 'abu dhabi cooperative society', 'abu dhabi co-operative society'] },
  // Brandfetch has no logo for sharjahcoop.ae (App Store 6479323100).
  { canonicalName: 'Sharjah Coop', domain: 'sharjahcoop.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/bc/77/ff/bc77ff25-3fee-da82-1534-daef24012bd6/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['sharjah coop', 'sharjah co-op', 'sharjah cooperative society', 'sharjah co-operative society'] },
  // Brandfetch has no logo for westzonegroup.com (App Store 1286286151).
  { canonicalName: 'West Zone', domain: 'westzonegroup.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/71/b7/ab/71b7ab69-f77a-f375-a5b0-eaec1f3c2d49/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['west zone', 'west zone supermarket', 'west zone fresh'] },
  { canonicalName: 'Panda', domain: 'panda.sa', aliases: ['panda', 'panda retail', 'hyperpanda', 'panda hypermarket'] },
  { canonicalName: 'Tamimi Markets', domain: 'tamimimarkets.com', aliases: ['tamimi markets'] },
  { canonicalName: 'Danube', domain: 'danube.sa', aliases: ['danube hypermarket', 'danube supermarket'] },
  { canonicalName: 'Othaim', domain: 'othaimmarkets.com', aliases: ['othaim', 'othaim markets', 'al othaim', 'abdullah al othaim markets'] },
  { canonicalName: 'BinDawood', domain: 'bindawood.com', aliases: ['bindawood', 'bin dawood'] },

  // Fuel
  { canonicalName: 'ADNOC', domain: 'adnoc.ae', aliases: ['adnoc', 'adnoc distribution', 'adnoc station', 'adnoc oasis', 'adnoc fuel', 'adnoc dist', 'adnoc service station'] },
  { canonicalName: 'ENOC', domain: 'enoc.com', aliases: ['enoc', 'enoc fuel', 'enoc pay', 'eppco', 'emirates petroleum', 'emirates petroleum com', 'emirates petroleum company', 'emirates petroleum products company'] },
  // Brandfetch has no logo for emarat.ae; Emarat's own app (App Store 1617993582).
  { canonicalName: 'Emarat', domain: 'emarat.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/18/b6/9f/18b69fcf-ad81-6ef1-11c3-f82b5d8b3d78/AppIcon-0-0-1x_U007emarketing-0-8-0-sRGB-85-220.png/256x256bb.jpg',
    aliases: ['emarat', 'emarat station', 'emarat petrol', 'emarat fuel', 'emirates general petroleum', 'emirates general petroleum corporation'] },
  { canonicalName: 'Aramco', domain: 'aramco.com', aliases: ['aramco', 'saudi aramco'] },
  { canonicalName: 'Petromin', domain: 'petromin.com', aliases: ['petromin'] },
  { canonicalName: 'Aldrees', domain: 'aldrees.com', aliases: ['aldrees', 'aldrees petroleum'] },

  // Telecoms, utilities, tolls and transit
  { canonicalName: 'Etisalat', domain: 'eand.com', aliases: ['etisalat', 'e&', 'e and', 'etisalat.ae', 'etisalat mobile app'] },
  { canonicalName: 'du', domain: 'du.ae', aliases: ['du', 'du.ae', 'du telecom', 'du mobile', 'du prepaid', 'du postpaid', 'emirates integrated telecom', 'emirates integrated telecommunications'] },
  // Brandfetch has no logo for virginmobile.ae (App Store 1198503948).
  { canonicalName: 'Virgin Mobile', domain: 'virginmobile.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/c1/d5/75/c1d575d5-9c9d-465c-0702-3bd5c89513aa/AppIcon-0-0-1x_U007emarketing-0-7-0-85-220.png/256x256bb.jpg',
    aliases: ['virgin mobile'] },
  { canonicalName: 'DEWA', domain: 'dewa.gov.ae', aliases: ['dewa', 'dewa bill', 'dewa.gov.ae', 'dubai electricity', 'dubai electricity and water', 'dubai electricity and water authority', 'dubai electricity & water authority'] },
  { canonicalName: 'SEWA', domain: 'sewa.gov.ae', aliases: ['sewa', 'sewa bill', 'sewa.gov.ae', 'sharjah electricity', 'sharjah electricity and water authority', 'sharjah electricity water and gas authority', 'sharjah electricity & water authority'] },
  // ADDC and AADC now bill as TAQA Distribution; Brandfetch has no logo for addc.ae or aadc.ae.
  { canonicalName: 'TAQA Distribution', domain: 'taqa.com', aliases: ['taqa', 'taqa distribution', 'addc', 'addc bill', 'abu dhabi distribution', 'abu dhabi distribution company', 'aadc', 'aadc bill', 'al ain distribution', 'al ain distribution company'] },
  { canonicalName: 'Etihad Water & Electricity', domain: 'etihadwe.ae', aliases: ['etihad we', 'etihad water and electricity', 'etihad water & electricity', 'fewa'] },
  { canonicalName: 'Empower', domain: 'empower.ae', aliases: ['empower', 'empower energy', 'empower energy solutions', 'emirates central cooling'] },
  // Brandfetch has no logo for salik.ae; Salik's own app (App Store 912158362).
  { canonicalName: 'Salik', domain: 'salik.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/73/6f/40/736f403e-afc2-c1c1-5029-7df52166e2e0/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/256x256bb.jpg',
    aliases: ['salik', 'salik recharge', 'salik top up', 'salik topup', 'salik top-up', 'salik toll', 'salik toll gate', 'salik company'] },
  { canonicalName: 'RTA', domain: 'rta.ae', aliases: ['rta', 'roads and transport authority', 'roads & transport authority', 'rta parking', 'mparking', 'rta smart'] },
  // nol is RTA's fare card; its own app's icon (App Store 1541976471).
  { canonicalName: 'nol', domain: 'rta.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/80/ff/58/80ff58f4-eee4-deb8-88cc-312cc3f4efdf/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['nol', 'nol card', 'nol pay', 'nol topup', 'nol top up', 'nol top-up', 'nol recharge'] },
  { canonicalName: 'stc', domain: 'stc.com.sa', aliases: ['stc', 'mystc', 'saudi telecom'] },
  { canonicalName: 'Mobily', domain: 'mobily.com.sa', aliases: ['mobily'] },
  { canonicalName: 'Zain', domain: 'zain.com', aliases: ['zain telecom', 'zain bahrain', 'zain jordan', 'zain iraq'] },
  { canonicalName: 'Saudi Electricity', domain: 'se.com.sa', aliases: ['saudi electricity', 'saudi electricity company'] },

  // Cafes and quick-service restaurants
  { canonicalName: 'Starbucks', domain: 'starbucks.com', aliases: ['starbucks', 'starbucks coffee'] },
  { canonicalName: 'Costa Coffee', domain: 'costa.co.uk', aliases: ['costa', 'costa coffee'] },
  { canonicalName: 'Tim Hortons', domain: 'timhortons.com', aliases: ['tim hortons', 'timhortons'] },
  { canonicalName: "McDonald's", domain: 'mcdonalds.com', aliases: ["mcdonald's", 'mcdonald’s', 'mcdonalds', 'mc donalds'] },
  { canonicalName: 'KFC', domain: 'kfc.com', aliases: ['kfc'] },
  { canonicalName: 'Burger King', domain: 'bk.com', aliases: ['burger king'] },
  { canonicalName: 'Shake Shack', domain: 'shakeshack.com', aliases: ['shake shack'] },
  { canonicalName: 'Five Guys', domain: 'fiveguys.com', aliases: ['five guys'] },
  { canonicalName: 'Pizza Hut', domain: 'pizzahut.com', aliases: ['pizza hut'] },
  { canonicalName: "Domino's", domain: 'dominos.com', aliases: ["domino's", 'dominos', "domino's pizza", 'dominos pizza'] },
  { canonicalName: 'Subway', domain: 'subway.com', aliases: ['subway'] },
  { canonicalName: "Hardee's", domain: 'hardees.com', aliases: ["hardee's", 'hardees'] },
  { canonicalName: "Papa John's", domain: 'papajohns.com', aliases: ["papa john's", 'papa johns'] },
  { canonicalName: "Dunkin'", domain: 'dunkindonuts.com', aliases: ['dunkin', "dunkin'", 'dunkin donuts', "dunkin' donuts"] },
  { canonicalName: 'Krispy Kreme', domain: 'krispykreme.com', aliases: ['krispy kreme'] },
  { canonicalName: 'Caribou Coffee', domain: 'cariboucoffee.com', aliases: ['caribou coffee', 'caribou'] },
  { canonicalName: 'Al Baik', domain: 'albaik.com', aliases: ['albaik', 'al baik'] },
  { canonicalName: "Nando's", domain: 'nandos.com', aliases: ["nando's", 'nandos'] },
  { canonicalName: 'Popeyes', domain: 'popeyes.com', aliases: ['popeyes'] },
  { canonicalName: 'Wingstop', domain: 'wingstop.com', aliases: ['wingstop'] },
  { canonicalName: 'Jollibee', domain: 'jollibee.com.ph', aliases: ['jollibee'] },
  { canonicalName: '%Arabica', domain: 'arabica.coffee', aliases: ['%arabica', '% arabica', 'arabica coffee'] },
  // Brandfetch has no logo for joejuice.com (App Store 1347116229).
  { canonicalName: 'Joe & the Juice', domain: 'joejuice.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/66/82/c6/6682c696-851d-83c7-31b1-eac26527b780/ios-icon-composer-0-0-1x_U007ephone-0-1-sRGB-85-220.png/256x256bb.jpg',
    aliases: ['joe & the juice', 'joe and the juice'] },

  // Retail
  { canonicalName: 'IKEA', domain: 'ikea.com', aliases: ['ikea'] },
  { canonicalName: 'ACE', domain: 'aceuae.com', aliases: ['ace', 'ace hardware'] },
  { canonicalName: 'Sharaf DG', domain: 'sharafdg.com', aliases: ['sharaf dg', 'sharafdg', 'sharaf dg llc'] },
  { canonicalName: 'Jumbo', domain: 'jumbo.ae', aliases: ['jumbo electronics'] },
  // Brandfetch has no logo for emaxme.com (App Store 1295681641).
  { canonicalName: 'Emax', domain: 'emaxme.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/40/e7/96/40e7961e-8033-1ea6-95ca-09b600024348/AppIcon-0-1x_U007epad-0-11-0-85-220-0.png/256x256bb.jpg',
    aliases: ['emax', 'emax electronics'] },
  { canonicalName: 'Virgin Megastore', domain: 'virginmegastore.ae', aliases: ['virgin megastore'] },
  // Brandfetch has no logo for centrepointstores.com; centrepoint.com is another company (App Store 1161310479).
  { canonicalName: 'Centrepoint', domain: 'centrepointstores.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/e6/e0/ec/e6e0eca6-cbdf-b3e6-c40d-a9fef1b95beb/AppIcon-1x_U007emarketing-0-8-0-85-220-0.png/256x256bb.jpg',
    aliases: ['centrepoint', 'centre point', 'centrepoint stores'] },
  { canonicalName: 'Max', domain: 'maxfashion.com', aliases: ['max', 'max fashion', 'max stores'] },
  { canonicalName: 'Home Centre', domain: 'homecentre.com', aliases: ['home centre', 'homecentre', 'home center'] },
  // Brandfetch has no logo for splashfashions.com (App Store 1157403562).
  { canonicalName: 'Splash', domain: 'splashfashions.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/2a/db/e1/2adbe152-3d16-6ae1-471c-6bf687ca538a/AppIcon-1x_U007emarketing-0-9-0-85-220-0.png/256x256bb.jpg',
    aliases: ['splash', 'splash fashion', 'splash fashions'] },
  { canonicalName: 'H&M', domain: 'hm.com', aliases: ['h&m', 'h & m', 'h and m', 'hm.com'] },
  { canonicalName: 'Zara', domain: 'zara.com', aliases: ['zara'] },
  // Brandfetch has no logo for namshi.com (App Store 840127349).
  { canonicalName: 'Namshi', domain: 'namshi.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/8c/98/bd/8c98bdfd-8246-47da-4a26-52aa229c57e6/AppIcon-0-0-1x_U007epad-0-1-85-220.png/256x256bb.jpg',
    aliases: ['namshi', 'namshi.com'] },
  { canonicalName: 'Ounass', domain: 'ounass.com', aliases: ['ounass'] },
  { canonicalName: 'Apple', domain: 'apple.com', aliases: ['apple', 'apple.com', 'apple.com/bill', 'apple services', 'itunes', 'itunes.com', 'itunes.com/bill', 'icloud', 'apple music', 'apple tv', 'apple one'] },
  { canonicalName: 'Dubai Duty Free', domain: 'dubaidutyfree.com', aliases: ['dubai duty free'] },
  { canonicalName: 'Decathlon', domain: 'decathlon.com', aliases: ['decathlon'] },
  { canonicalName: 'SHEIN', domain: 'shein.com', aliases: ['shein', 'shein.com'] },
  { canonicalName: 'Temu', domain: 'temu.com', aliases: ['temu', 'temu.com'] },
  { canonicalName: 'AliExpress', domain: 'aliexpress.com', aliases: ['aliexpress', 'aliexpress.com'] },
  { canonicalName: 'Jarir', domain: 'jarir.com', aliases: ['jarir', 'jarir bookstore'] },
  { canonicalName: 'eXtra', domain: 'extra.com', aliases: ['extra stores', 'extra.com', 'united electronics'] },
  { canonicalName: 'Sephora', domain: 'sephora.com', aliases: ['sephora'] },
  { canonicalName: 'Bath & Body Works', domain: 'bathandbodyworks.com', aliases: ['bath & body works', 'bath and body works'] },
  { canonicalName: 'Nike', domain: 'nike.com', aliases: ['nike'] },
  { canonicalName: 'adidas', domain: 'adidas.com', aliases: ['adidas'] },
  { canonicalName: 'Uniqlo', domain: 'uniqlo.com', aliases: ['uniqlo'] },
  { canonicalName: 'Marks & Spencer', domain: 'marksandspencer.com', aliases: ['marks & spencer', 'marks and spencer', 'm&s', 'm and s', 'm&s simply food', 'm and s simply food'] },

  // Pharmacies
  { canonicalName: 'Aster Pharmacy', domain: 'asterpharmacy.ae', aliases: ['aster pharmacy'] },
  { canonicalName: 'Life Pharmacy', domain: 'lifepharmacy.com', aliases: ['life pharmacy'] },
  { canonicalName: 'Boots', domain: 'boots.com', aliases: ['boots', 'boots pharmacy'] },
  // Brandfetch has no logo for binsina.ae (App Store 1633403246).
  { canonicalName: 'BinSina', domain: 'binsina.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/5e/1c/c4/5e1cc4a7-b57e-4d0f-e616-0fce5901816f/AppIcon-0-0-1x_U007emarketing-0-8-0-0-85-220.png/256x256bb.jpg',
    aliases: ['binsina', 'bin sina', 'binsina pharmacy'] },
  { canonicalName: 'Nahdi', domain: 'nahdi.sa', aliases: ['nahdi', 'nahdi pharmacy', 'al nahdi', 'nahdi medical'] },
  { canonicalName: 'Al-Dawaa', domain: 'al-dawaa.com', aliases: ['al dawaa', 'al-dawaa', 'aldawaa', 'al dawaa pharmacy', 'al-dawaa pharmacy'] },

  // Streaming, software and subscriptions
  { canonicalName: 'Netflix', domain: 'netflix.com', aliases: ['netflix', 'netflix.com'] },
  { canonicalName: 'Spotify', domain: 'spotify.com', aliases: ['spotify', 'spotify ab', 'spotify.com', 'spotify premium'] },
  { canonicalName: 'Anghami', domain: 'anghami.com', aliases: ['anghami', 'anghami plus'] },
  { canonicalName: 'OSN+', domain: 'osnplus.com', aliases: ['osn', 'osn+', 'osn plus', 'osnplus'] },
  // Brandfetch shows the MBC Group mark for shahid.mbc.net; Shahid's own app (App Store 879915134).
  { canonicalName: 'Shahid', domain: 'shahid.mbc.net',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/d4/d1/79/d4d179c9-e761-203c-1d5b-529084d3a80c/AppIcon-0-0-1x_U007emarketing-0-0-0-11-0-0-85-220.png/256x256bb.jpg',
    aliases: ['shahid', 'shahid vip', 'mbc shahid'] },
  { canonicalName: 'YouTube', domain: 'youtube.com', aliases: ['youtube', 'youtube premium', 'youtube music', 'google *youtube', 'google youtube', 'google *youtube premium', 'youtubepremium'] },
  { canonicalName: 'Google', domain: 'google.com', aliases: ['google', 'google one', 'google *google one', 'google play', 'google *google play', 'google storage', 'google *google storage', 'google gemini', 'google workspace', 'google cloud'] },
  { canonicalName: 'OpenAI', domain: 'openai.com', aliases: ['openai', 'chatgpt', 'chatgpt plus', 'chatgpt subscription', 'openai *chatgpt', 'openai *chatgpt subscr', 'openai chatgpt'] },
  { canonicalName: 'Claude', domain: 'claude.ai', aliases: ['claude', 'claude.ai', 'claude ai', 'claude.ai subscription'] },
  { canonicalName: 'Anthropic', domain: 'anthropic.com', aliases: ['anthropic'] },
  { canonicalName: 'Microsoft', domain: 'microsoft.com', aliases: ['microsoft', 'microsoft*store', 'microsoft *store', 'msft'] },
  { canonicalName: 'Xbox', domain: 'xbox.com', aliases: ['xbox', 'xbox game pass', 'microsoft*xbox', 'xbox live'] },
  { canonicalName: 'PlayStation', domain: 'playstation.com', aliases: ['playstation', 'playstation plus', 'playstation network', 'sony playstation', 'psn'] },
  { canonicalName: 'Steam', domain: 'steampowered.com', aliases: ['steam', 'steamgames.com', 'steam purchase', 'steampowered.com'] },
  { canonicalName: 'Disney+', domain: 'disneyplus.com', aliases: ['disney+', 'disney plus', 'disneyplus'] },
  { canonicalName: 'STARZPLAY', domain: 'starzplay.com', aliases: ['starzplay', 'starz play'] },
  { canonicalName: 'Adobe', domain: 'adobe.com', aliases: ['adobe', 'adobe systems', 'adobe inc'] },
  { canonicalName: 'Canva', domain: 'canva.com', aliases: ['canva'] },
  { canonicalName: 'LinkedIn', domain: 'linkedin.com', aliases: ['linkedin', 'linkedin premium'] },
  { canonicalName: 'TOD', domain: 'tod.tv', aliases: ['tod tv', 'tod.tv'] },

  // Travel
  { canonicalName: 'Emirates', domain: 'emirates.com', aliases: ['emirates', 'emirates airline', 'emirates airlines', 'emirates.com', 'emirates skywards'] },
  { canonicalName: 'flydubai', domain: 'flydubai.com', aliases: ['flydubai'] },
  { canonicalName: 'Etihad', domain: 'etihad.com', aliases: ['etihad airways', 'etihad.com'] },
  { canonicalName: 'Air Arabia', domain: 'airarabia.com', aliases: ['air arabia', 'airarabia'] },
  { canonicalName: 'Booking.com', domain: 'booking.com', aliases: ['booking.com', 'booking com'] },
  { canonicalName: 'Airbnb', domain: 'airbnb.com', aliases: ['airbnb'] },
  { canonicalName: 'Saudia', domain: 'saudia.com', aliases: ['saudia', 'saudia airlines'] },
  { canonicalName: 'flynas', domain: 'flynas.com', aliases: ['flynas'] },
  { canonicalName: 'flyadeal', domain: 'flyadeal.com', aliases: ['flyadeal'] },
  { canonicalName: 'Qatar Airways', domain: 'qatarairways.com', aliases: ['qatar airways'] },
  { canonicalName: 'Agoda', domain: 'agoda.com', aliases: ['agoda', 'agoda.com'] },

  // Cinemas and gyms
  // Brandfetch has no logo for voxcinemas.com (App Store 669495038).
  { canonicalName: 'VOX Cinemas', domain: 'voxcinemas.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/e2/80/ab/e280abf2-6828-2ba3-3a4c-32c542a32120/AppIcon-0-0-1x_U007epad-0-1-0-sRGB-85-220.png/256x256bb.jpg',
    aliases: ['vox', 'vox cinemas', 'vox cinema'] },
  { canonicalName: 'Reel Cinemas', domain: 'reelcinemas.com', aliases: ['reel cinemas', 'reel cinema'] },
  { canonicalName: 'Novo Cinemas', domain: 'novocinemas.com', aliases: ['novo cinemas', 'novo cinema'] },
  { canonicalName: 'Roxy Cinemas', domain: 'theroxycinemas.com', aliases: ['roxy cinemas', 'roxy cinema'] },
  // Brandfetch has no logo for muvicinemas.com (App Store 1482746718).
  { canonicalName: 'muvi Cinemas', domain: 'muvicinemas.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/ca/ea/ae/caeaae39-2f1b-1f23-dc85-0a3591a30c22/AppIcon-0-0-1x_U007emarketing-0-11-0-0-85-220.png/256x256bb.jpg',
    aliases: ['muvi', 'muvi cinemas'] },
  { canonicalName: 'Fitness First', domain: 'fitnessfirstme.com', aliases: ['fitness first'] },
  { canonicalName: 'GymNation', domain: 'gymnation.com', aliases: ['gymnation', 'gym nation'] },
  { canonicalName: "Gold's Gym", domain: 'goldsgym.com', aliases: ["gold's gym", 'golds gym'] },

  // Services, exchange houses and property
  { canonicalName: 'dubizzle', domain: 'dubizzle.com', aliases: ['dubizzle'] },
  { canonicalName: 'Aramex', domain: 'aramex.com', aliases: ['aramex'] },
  { canonicalName: 'Al Ansari Exchange', domain: 'alansariexchange.com', aliases: ['al ansari exchange', 'alansari exchange'] },
  { canonicalName: 'Lulu Exchange', domain: 'luluexchange.com', aliases: ['lulu exchange', 'lulu money', 'lulu international exchange'] },
  { canonicalName: 'Emaar', domain: 'emaar.com', aliases: ['emaar', 'emaar properties', 'emaar malls'] },

  // Outside the UAE and Saudi Arabia: brands whose card descriptor or
  // Brandfetch profile leads the search astray, found by the worldwide eval
  // (docs/1.0.2-logo-global-eval.md) and checked by eye. `countries` limits a
  // name that is another business elsewhere.
  { canonicalName: 'Forever 21', domain: 'forever21.com', aliases: ['forever 21', 'forever21', 'forever xxi'] },
  { canonicalName: 'Walmart', domain: 'walmart.com', aliases: ['walmart', 'wal-mart', 'wal mart', 'walmart.com', 'wm supercenter', 'walmart supercenter', 'wal-mart supercenter'] },
  { canonicalName: 'Costco', domain: 'costco.com', aliases: ['costco', 'costco whse', 'costco wholesale', 'costco.com'] },
  { canonicalName: 'Whole Foods Market', domain: 'wholefoodsmarket.com', aliases: ['whole foods', 'whole foods market', 'wholefds mkt', 'wholefds', 'wholefoods'] },
  { canonicalName: 'Glovo', domain: 'glovoapp.com', aliases: ['glovo', 'glovoapp', 'glovo app'] },
  { canonicalName: 'IndiGo', domain: 'goindigo.in', aliases: ['indigo', 'indigo airlines', 'interglobe aviation'], countries: ['IN'] },
  { canonicalName: 'Vivo', domain: 'vivo.com.br', aliases: ['vivo', 'telefonica vivo'], countries: ['BR'] },
  { canonicalName: 'Kmart', domain: 'kmart.com.au', aliases: ['kmart', 'kmart australia'], countries: ['AU'] },
  { canonicalName: 'WOQOD', domain: 'woqod.com', aliases: ['woqod', 'qatar fuel'] },
  { canonicalName: 'SASCO', domain: 'sasco.com.sa', aliases: ['sasco'], countries: ['SA'] },
  // almeera.com.qa has no Brandfetch logo, so this keeps the letter instead of almeera.me's.
  { canonicalName: 'Al Meera', domain: 'almeera.com.qa', aliases: ['al meera', 'almeera'], countries: ['QA'] },
  { canonicalName: 'HyperOne', domain: 'hyperone.com.eg', aliases: ['hyperone', 'hyper one'], countries: ['EG'] },
  // Gulf and Levant utilities, telecoms and chains
  { canonicalName: 'Kudu', domain: 'kudu.com.sa', aliases: ['kudu'], countries: ['SA'] },
  { canonicalName: 'SACO', domain: 'saco.sa', aliases: ['saco'], countries: ['SA'] },
  { canonicalName: 'Kahramaa', domain: 'km.qa', aliases: ['kahramaa'] },
  { canonicalName: 'The Sultan Center', domain: 'sultan-center.com', aliases: ['the sultan center', 'sultan center', 'the sultan centre', 'sultan centre'] },
  { canonicalName: 'Batelco', domain: 'batelco.com', aliases: ['batelco', 'beyon'] },
  { canonicalName: 'EWA', domain: 'ewa.bh', aliases: ['ewa', 'electricity and water authority'], countries: ['BH'] },
  { canonicalName: 'Omantel', domain: 'omantel.om', aliases: ['omantel', 'oman telecommunications'] },
  { canonicalName: 'El Ezaby Pharmacy', domain: 'elezabypharmacy.com', aliases: ['el ezaby', 'el ezaby pharmacy', 'elezaby'] },
  { canonicalName: 'JEPCO', domain: 'jepco.com.jo', aliases: ['jepco', 'jordanian electric power'], countries: ['JO'] },
  // United Kingdom
  { canonicalName: 'Lidl', domain: 'lidl.com', aliases: ['lidl', 'lidl gb', 'lidl uk', 'lidl dienstl', 'lidl stiftung'] },
  { canonicalName: 'ALDI', domain: 'aldi-sued.de', aliases: ['aldi', 'aldi sued', 'aldi sud', 'aldi süd', 'aldi stores'], countries: ['GB', 'IE', 'US', 'AU', 'DE', 'AT', 'CH', 'IT', 'SI', 'HU'] },
  { canonicalName: 'TfL', domain: 'tfl.gov.uk', aliases: ['tfl', 'tfl travel ch', 'tfl travel charge', 'transport for london'] },
  { canonicalName: 'Three', domain: 'three.co.uk', aliases: ['three', 'three uk', 'three.co.uk', 'hutchison 3g'], countries: ['GB'] },
  { canonicalName: 'Wetherspoon', domain: 'jdwetherspoon.com', aliases: ['wetherspoon', 'wetherspoons', 'jd wetherspoon', 'j d wetherspoon'] },
  // United States and Canada
  { canonicalName: "Lowe's", domain: 'lowes.com', aliases: ['lowes', "lowe's", 'lowes home improvement'] },
  { canonicalName: 'AT&T', domain: 'att.com', aliases: ['at&t', 'att', 'at&t wireless'] },
  { canonicalName: 'Xfinity', domain: 'xfinity.com', aliases: ['xfinity', 'comcast', 'comcast xfinity', 'comcast cable'] },
  { canonicalName: 'Delta', domain: 'delta.com', aliases: ['delta air lines', 'delta airlines', 'delta air'] },
  { canonicalName: 'American Express', domain: 'americanexpress.com', aliases: ['amex', 'american express', 'amex epayment', 'american express ach'] },
  { canonicalName: 'Petro-Canada', domain: 'petro-canada.ca', aliases: ['petro-canada', 'petro canada', 'petrocanada'] },
  { canonicalName: 'SAQ', domain: 'saq.com', aliases: ['saq', 'societe des alcools du quebec'], countries: ['CA'] },
  // Europe
  { canonicalName: 'Free', domain: 'free.fr', aliases: ['free mobile', 'free telecom', 'freebox'] },
  { canonicalName: 'REWE', domain: 'rewe.de', aliases: ['rewe', 'rewe markt', 'rewe city'] },
  { canonicalName: 'EDEKA', domain: 'edeka.de', aliases: ['edeka', 'edeka center'] },
  { canonicalName: 'dm', domain: 'dm.de', aliases: ['dm drogerie markt', 'dm-drogerie markt', 'dm drogeriemarkt', 'dm fil'] },
  { canonicalName: 'Deutsche Bahn', domain: 'bahn.de', aliases: ['db vertrieb', 'deutsche bahn', 'db fernverkehr', 'db bahn', 'db regio'] },
  { canonicalName: 'MediaMarkt', domain: 'mediamarkt.de', aliases: ['media markt', 'mediamarkt', 'media-markt'] },
  { canonicalName: 'Aral', domain: 'aral.de', aliases: ['aral'], countries: ['DE'] },
  { canonicalName: 'Netto', domain: 'netto-online.de', aliases: ['netto marken-discount', 'netto marken discount', 'netto filiale'] },
  { canonicalName: 'Lieferando', domain: 'lieferando.de', aliases: ['lieferando', 'lieferando.de'] },
  { canonicalName: 'Dia', domain: 'dia.es', aliases: ['dia', 'dia supermercados'], countries: ['ES'] },
  { canonicalName: 'Movistar', domain: 'movistar.es', aliases: ['movistar', 'telefonica movistar'], countries: ['ES'] },
  { canonicalName: 'Moeve', domain: 'cepsa.com', aliases: ['cepsa', 'moeve'] },
  { canonicalName: 'Eni', domain: 'eni.com', aliases: ['eni', 'enilive', 'eni live', 'agip eni'], countries: ['IT'] },
  { canonicalName: 'Kruidvat', domain: 'kruidvat.nl', aliases: ['kruidvat'] },
  { canonicalName: 'NS', domain: 'ns.nl', aliases: ['ns groep', 'ns reizigers', 'ns'], countries: ['NL'] },
  { canonicalName: 'Thuisbezorgd', domain: 'thuisbezorgd.nl', aliases: ['thuisbezorgd', 'thuisbezorgd.nl'] },
  { canonicalName: 'Jumbo', domain: 'jumbo.com', aliases: ['jumbo', 'jumbo supermarkten'], countries: ['NL', 'BE'] },
  { canonicalName: 'PLUS', domain: 'plus.nl', aliases: ['plus', 'plus supermarkt'], countries: ['NL'] },
  // India and Pakistan
  { canonicalName: 'Jio', domain: 'jio.com', aliases: ['jio', 'reliance jio', 'jio prepaid', 'jiomart'] },
  { canonicalName: 'IRCTC', domain: 'irctc.co.in', aliases: ['irctc', 'irctc ticketing'] },
  { canonicalName: 'Ola', domain: 'olacabs.com', aliases: ['ola', 'ola cabs', 'olacabs'], countries: ['IN'] },
  { canonicalName: 'IndianOil', domain: 'iocl.com', aliases: ['indian oil', 'indianoil', 'iocl'] },
  { canonicalName: 'Bharat Petroleum', domain: 'bharatpetroleum.in', aliases: ['bpcl', 'bharat petroleum'] },
  { canonicalName: 'Tata CLiQ', domain: 'tatacliq.com', aliases: ['tata cliq', 'tatacliq'] },
  { canonicalName: 'K-Electric', domain: 'ke.com.pk', aliases: ['k-electric', 'k electric', 'kelectric'] },
  { canonicalName: 'Imtiaz', domain: 'imtiaz.com.pk', aliases: ['imtiaz', 'imtiaz super market', 'imtiaz supermarket'], countries: ['PK'] },
  // Turkey and Latin America
  { canonicalName: 'ŞOK', domain: 'sokmarket.com.tr', aliases: ['sok market', 'şok market', 'sok marketler', 'şok marketler'] },
  { canonicalName: '99', domain: '99app.com', aliases: ['99app', '99 app', '99 taxis', '99taxis'] },
  { canonicalName: 'OXXO', domain: 'oxxo.com', aliases: ['oxxo', 'tiendas oxxo'], countries: ['MX', 'CO', 'PE', 'CL', 'BR'] },
  { canonicalName: 'CFE', domain: 'cfe.mx', aliases: ['cfe', 'comision federal de electricidad'], countries: ['MX'] },
  { canonicalName: 'Pemex', domain: 'pemex.com', aliases: ['pemex'] },
  { canonicalName: 'Tiendas D1', domain: 'tiendasd1.com', aliases: ['tiendas d1', 'd1'], countries: ['CO'] },
  { canonicalName: 'Plaza Vea', domain: 'plazavea.com.pe', aliases: ['plaza vea', 'plazavea'] },
  { canonicalName: 'Wong', domain: 'wong.pe', aliases: ['wong', 'supermercados wong'], countries: ['PE'] },
  // Singapore
  { canonicalName: 'FairPrice', domain: 'fairprice.com.sg', aliases: ['ntuc fairprice', 'fairprice', 'fairprice finest', 'fairprice xtra'] },
  { canonicalName: 'Shopee', domain: 'shopee.com', aliases: ['shopee', 'shopeepay', 'shopee pay'] },
  { canonicalName: 'Lazada', domain: 'lazada.com', aliases: ['lazada'] },
  { canonicalName: 'Guardian', domain: 'guardian.com.sg', aliases: ['guardian health', 'guardian pharmacy', 'guardian health & beauty'], countries: ['SG'] },
];

// Exact single words that are also common given or family names ("Tamara",
// "Al Ansari") or another business in the other market ("Danube" Home) are left
// to Brand Search, where only a claimed brand is accepted.
// Merchants whose Brandfetch name match is a different company (checked by eye),
// with no correct logo on any domain Brandfetch has and no official app icon
// fit to pin. They keep their letter.
const NO_RELIABLE_LOGO: readonly string[] = [
  'babyshop', // babyshop.com on Brandfetch is another retailer; the Landmark app icon carries a sale banner
  'drogasil', // Brandfetch's drogasil.com.br artwork is Akamai's logo (worldwide eval, checked by eye)
  'picard', // Brandfetch's picard.fr artwork is a generic refresh icon; picard.com.sg is another company
];

/** The key MERCHANTS aliases and NO_RELIABLE_LOGO are written in. */
function identityKey(candidate: string): string {
  return candidate.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function hasNoReliableLogo(candidate: string): boolean {
  return NO_RELIABLE_LOGO.includes(identityKey(candidate));
}

/** Whether a cleaned name is a reviewed alias in any country: cleanup stops there. */
export function isReviewedAlias(candidate: string): boolean {
  const key = identityKey(candidate);
  return MERCHANTS.some(value => value.aliases.includes(key));
}

/**
 * The reviewed brand for a cleaned name. An entry limited to some countries
 * ("Vivo" is Brazil's phone company, but a phone maker elsewhere) applies only
 * for a user in one of them; omit `country` only in tests of the table itself.
 */
export function verifiedMerchantIdentity(candidate: string, country?: string | null): VerifiedMerchantIdentity | null {
  const key = identityKey(candidate);
  const identity = MERCHANTS.find(value => value.aliases.includes(key)
    && (!value.countries || country === undefined || (!!country && value.countries.includes(country))));
  if (!identity) return null;
  const { canonicalName, domain, logoUrl } = identity;
  return logoUrl ? { canonicalName, domain, logoUrl } : { canonicalName, domain };
}

/** Every reviewed identity with its aliases, for the identity-table tests. */
export function verifiedMerchantIdentities(): readonly ReviewedMerchant[] {
  return MERCHANTS;
}

function brandfetchClientId(): string {
  return process.env.EXPO_PUBLIC_WAFRA_BRANDFETCH_CLIENT_ID?.trim() || '1idPBg9EKr252UlBUPZ';
}

const BRANDFETCH_CDN_HOST = 'cdn.brandfetch.io';
// The only hosts logo artwork is drawn from: Brandfetch's Logo API CDN, and
// Apple's App Store artwork CDN for the fixed icons above.
const LOGO_IMAGE_HOSTS: readonly string[] = [BRANDFETCH_CDN_HOST, 'is1-ssl.mzstatic.com'];

let requestHeaders: Readonly<Record<string, string>> | null = null;

/**
 * Brandfetch requires a Referer naming the requesting site. A native app has
 * none, so search and logo requests name Wafra's public site (the origin of
 * the configured privacy-policy link). A browser sends its own Referer and
 * forbids setting one, so web sends none. Stable, so image sources do not change.
 */
export function brandfetchRequestHeaders(): Readonly<Record<string, string>> {
  if (requestHeaders) return requestHeaders;
  const site = Platform.OS === 'web' ? null : configuredPublicUrl('privacyPolicyUrl');
  const headers: Record<string, string> = site ? { Referer: `${new URL(site).origin}/` } : {};
  requestHeaders = Object.freeze(headers);
  return requestHeaders;
}

/**
 * A hotlinked logo image source. Only Brandfetch's CDN gets the Referer its
 * terms require; Apple's icon CDN gets no extra header. Headers only where they
 * exist: on web, expo-image would otherwise fetch the image itself instead of
 * using an <img>.
 */
export function logoImageSource(uri: string): { uri: string; headers?: Readonly<Record<string, string>> } {
  const headers = brandfetchRequestHeaders();
  return headers.Referer && uri.startsWith(`https://${BRANDFETCH_CDN_HOST}/`) ? { uri, headers } : { uri };
}

/**
 * Build artwork only from a validated brand domain, never from an arbitrary URL.
 * fallback/404 makes a domain Brandfetch has no logo for fail to load, so the
 * avatar keeps its letter instead of drawing Brandfetch's blank placeholder.
 */
export function verifiedLogoUrl(domain: string): string | null {
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,62})\.)+[a-z]{2,24}$/i.test(domain)) return null;
  return `https://${BRANDFETCH_CDN_HOST}/domain/${encodeURIComponent(domain)}/fallback/404?c=${encodeURIComponent(brandfetchClientId())}`;
}

/** A fixed official image URL, accepted only over https from an allowed logo host. */
export function officialLogoUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
  return LOGO_IMAGE_HOSTS.includes(parsed.hostname) ? parsed.href : null;
}

/** A reviewed identity's artwork: its fixed official image, else Brandfetch's logo for its domain. */
export function identityLogoUrl(identity: { readonly domain: string; readonly logoUrl?: string }): string | null {
  return identity.logoUrl !== undefined ? officialLogoUrl(identity.logoUrl) : verifiedLogoUrl(identity.domain);
}

/**
 * Whether a domain's first label spells a compact (space-free, normalized)
 * name: "spotify" on spotify.com. An unclaimed Brandfetch brand is only
 * evidence of the merchant when it does: anyone can sit unclaimed under a name.
 */
export function domainSpellsName(compactName: string, domain: string): boolean {
  const label = domain.toLowerCase().split('.')[0].replace(/[^a-z0-9]/g, '');
  return label.length > 0 && label === compactName;
}

/** Brand Search is intentionally name-only: amounts, account tails and raw bank text never belong here. */
export function brandfetchSearchUrl(name: string): string | null {
  const clean = name.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!clean || clean.length > 80 || /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(clean)) return null;
  return `https://api.brandfetch.io/v2/search/${encodeURIComponent(clean)}?c=${encodeURIComponent(brandfetchClientId())}`;
}

/**
 * Apple's App Store search, also name-only: the cleaned merchant name and the
 * storefront of the user's country (the US store when nobody has said). Five
 * results are enough; the resolver accepts one only when its name and its
 * developer's website both name the merchant.
 */
export function appStoreSearchUrl(name: string, country: string | null): string | null {
  const clean = name.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (!clean || clean.length > 80 || /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(clean)) return null;
  const storefront = country && /^[A-Z]{2}$/.test(country) ? country.toLowerCase() : 'us';
  return `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=software&country=${storefront}&limit=5`;
}

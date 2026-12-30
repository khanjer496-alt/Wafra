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
  /**
   * 'site': draw the brand's own website icon (siteIconUrl) instead of
   * Brandfetch's, where Brandfetch's is a wordmark people do not recognise
   * as the app (noon's black "noon" text; the site icon is its yellow ring).
   * Checked by eye per brand (docs/1.0.2-logo-icons.md).
   */
  readonly icon?: 'site';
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
  /**
   * The brand's bank messages put a branch, area or mall after its name
   * ("ADNOC Khalidiya 579"), and the name is distinctive enough that a prefix
   * proves it: true, or the countries where that holds ("Panda" is the Saudi
   * grocer only in Saudi Arabia; "Panda Wok" elsewhere is not). Names that are
   * also words, people or places (Emirates, Apple, Costa, Three) never set it.
   */
  readonly branches?: true | readonly string[];
};

const MERCHANTS: readonly ReviewedMerchant[] = [
  // Delivery, rides and payments
  { canonicalName: 'Talabat', domain: 'talabat.com', branches: true, aliases: ['talabat', 'talabat.com', 'talabat mart', 'talabat food', 'talabat pro', 'طلبات', 'طلبات مارت', 'طلبات برو'] },
  // keeta.com on Brandfetch is another company; this is Keeta's own app (App Store 1662451643).
  { canonicalName: 'Keeta', domain: 'keeta-global.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/3c/3b/09/3c3b09d2-674a-7e37-1814-e9a145fe8231/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['keeta', 'keeta food', 'keeta delivery', 'كيتا'] },
  { canonicalName: 'Deliveroo', domain: 'deliveroo.co.uk', aliases: ['deliveroo', 'deliveroo.ae', 'roofoods', 'deliveroo.co.uk', 'ديليفرو', 'ديليفيرو'] },
  { canonicalName: 'Careem', domain: 'careem.com', aliases: ['careem', 'careem ride', 'careem rides', 'careem food', 'careem now', 'careem quik', 'careem plus', 'careem pay', 'careem hala', 'careem bike', 'careem networks', 'كريم فود', 'كريم باي', 'كريم بلس', 'كريم كويك'] },
  { canonicalName: 'Uber', domain: 'uber.com', aliases: ['uber', 'uber trip', 'uber *trip', 'uber eats', 'uber *eats', 'ubereats', 'uber bv', 'uber b.v.', 'ubertrip', 'أوبر', 'اوبر', 'أوبر إيتس', 'اوبر ايتس'] },
  // Yango rides (UAE App Store 1437157286). The domain artwork is the group wordmark.
  { canonicalName: 'Yango', domain: 'yango.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/8a/53/15/8a5315a2-d61b-7019-582f-582d9d4c7020/AppIcon-0-0-1x_U007emarketing-0-6-0-0-85-220.png/256x256bb.jpg',
    aliases: ['yango', 'yango ride', 'yango rides', 'yango taxi', 'يانغو', 'يانجو'] },
  { canonicalName: 'noon', domain: 'noon.com', branches: true, icon: 'site', aliases: ['noon', 'noon.com', 'noon minutes', 'noon food', 'noon daily', 'noon e commerce', 'noon ecommerce', 'noon payments', 'noon one', 'نون', 'نون فود', 'نون مينتس', 'نون دوت كوم'] },
  { canonicalName: 'Amazon', domain: 'amazon.com', aliases: ['amazon', 'amazon.ae', 'amazon.com', 'amazon.sa', 'amazon prime', 'amzn mktp', 'amazon marketplace', 'amazon mktplace',
    'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.es', 'amazon.it', 'amazon.nl', 'amazon.in', 'amazon.eg', 'amazon.com.tr', 'amazon.com.br',
    'amazon.com.mx', 'amazon.ca', 'amazon.sg', 'amazon.com.au', 'amzn', 'amzn mktplace', 'amazon.co.uk marketplace', 'أمازون', 'امازون', 'أمازون برايم', 'امازون برايم'] },
  { canonicalName: 'Prime Video', domain: 'primevideo.com', aliases: ['prime video', 'primevideo.com', 'amazon prime video'] },
  { canonicalName: 'InstaShop', domain: 'instashop.com', branches: true, icon: 'site', aliases: ['instashop', 'instashop.com', 'instashop dmcc', 'انستاشوب', 'إنستاشوب'] },
  { canonicalName: 'Smiles', domain: 'smiles.ae', aliases: ['smiles', 'smiles by etisalat', 'smiles by e&'] },
  { canonicalName: 'HungerStation', domain: 'hungerstation.com', branches: true, aliases: ['hungerstation', 'hunger station', 'هنقرستيشن', 'هنقر ستيشن', 'هنجرستيشن'] },
  // jahez.com on Brandfetch is a review-site badge; this is Jahez's own app (App Store 1137352156).
  { canonicalName: 'Jahez', domain: 'jahez.net',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/ec/39/61/ec396136-f4bb-da9d-8453-1fe6e45f57c4/AppIcon-0-0-1x_U007epad-0-1-0-85-220.png/256x256bb.jpg',
    aliases: ['jahez', 'تطبيق جاهز'] },
  { canonicalName: 'Mrsool', domain: 'mrsool.co', aliases: ['mrsool', 'مرسول'] },
  { canonicalName: 'Tabby', domain: 'tabby.ai', aliases: ['tabby', 'tabby.ai', 'tabby fz llc', 'تابي'] },
  { canonicalName: 'Tamara', domain: 'tamara.co', aliases: ['tamara.co'] },
  { canonicalName: 'PayPal', domain: 'paypal.com', aliases: ['paypal', 'paypal.com', 'باي بال', 'بايبال'] },

  // Groceries and hypermarkets
  { canonicalName: 'Carrefour', domain: 'carrefour.com', branches: true, aliases: ['carrefour', 'carrefour hypermarket', 'carrefour market', 'carrefour city', 'carrefour express', 'maf carrefour', 'carrefouruae', 'carrefour.com', 'كارفور', 'كارفور ماركت', 'كارفور هايبرماركت'] },
  // Brandfetch has no logo for luluhypermarket.com (App Store 6739010114).
  { canonicalName: 'LuLu', domain: 'luluhypermarket.com', branches: true,
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/48/13/e6/4813e696-ff10-4dbd-baf5-89174f2cfb02/AppIcon-0-1x_U007epad-0-1-85-220-0.png/256x256bb.jpg',
    aliases: ['lulu', 'lulu hypermarket', 'lulu supermarket', 'lulu express', 'lulu center', 'lulu centre', 'lulu hyper market', 'lulu fresh market', 'لولو هايبرماركت', 'لولو هايبر ماركت', 'لولو سوبرماركت', 'لولو إكسبريس'] },
  // Brandfetch has only the Spinneys wordmark; its own App Store app's icon (App Store 1518538261).
  { canonicalName: 'Spinneys', domain: 'spinneys.com', branches: true,
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/12/92/48/12924822-5449-6589-7707-1dcb1098969f/AppIcon-0-0-1x_U007ephone-0-1-0-85-220.png/256x256bb.jpg',
    aliases: ['spinneys', 'spinneys food', 'سبينيس'] },
  { canonicalName: 'Waitrose', domain: 'waitrose.com', branches: true, icon: 'site', aliases: ['waitrose', 'waitrose & partners', 'waitrose and partners', 'ويتروز'] },
  { canonicalName: 'Union Coop', domain: 'unioncoop.ae', branches: true, aliases: ['union coop', 'union co-op', 'union co op', 'union cooperative society', 'union co-operative society', 'union co operative society', 'تعاونية الاتحاد', 'جمعية الاتحاد التعاونية'] },
  { canonicalName: 'Choithrams', domain: 'choithrams.com', branches: true, icon: 'site', aliases: ['choithrams', 'choithrams supermarket', 'شويترامس'] },
  { canonicalName: 'Nesto', domain: 'nestogroup.com', branches: true, aliases: ['nesto', 'nesto hypermarket', 'nesto supermarket', 'نستو هايبرماركت'] },
  { canonicalName: 'Grandiose', domain: 'grandiose.ae', branches: true, aliases: ['grandiose', 'grandiose supermarket'] },
  // Brandfetch has only the Al Maya Group wordmark; its own App Store app's icon (App Store 6479360158).
  { canonicalName: 'Al Maya', domain: 'almaya.ae', branches: true,
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/39/da/4d/39da4d0c-91f7-2b3f-71d6-5bded2add031/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['al maya', 'almaya', 'al maya supermarket', 'al maya group'] },
  { canonicalName: 'Viva', domain: 'vivasupermarket.com', branches: true, aliases: ['viva supermarket'] },
  { canonicalName: 'Kibsons', domain: 'kibsons.com', aliases: ['kibsons', 'kibsons international'] },
  // Brandfetch has no logo for adcoop.com (App Store 6737814499).
  { canonicalName: 'Abu Dhabi Coop', domain: 'adcoop.com', branches: true,
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/1f/a9/09/1fa909b0-8670-c6c1-b4e0-24743f784196/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['adcoop', 'abu dhabi coop', 'abu dhabi co-op', 'abu dhabi cooperative society', 'abu dhabi co-operative society', 'تعاونية أبوظبي', 'تعاونية ابوظبي'] },
  // Brandfetch has no logo for sharjahcoop.ae (App Store 6479323100).
  { canonicalName: 'Sharjah Coop', domain: 'sharjahcoop.ae', branches: true,
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/bc/77/ff/bc77ff25-3fee-da82-1534-daef24012bd6/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['sharjah coop', 'sharjah co-op', 'sharjah cooperative society', 'sharjah co-operative society', 'تعاونية الشارقة'] },
  // Brandfetch has no logo for westzonegroup.com (App Store 1286286151).
  { canonicalName: 'West Zone', domain: 'westzonegroup.com', branches: true,
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/71/b7/ab/71b7ab69-f77a-f375-a5b0-eaec1f3c2d49/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['west zone', 'west zone supermarket', 'west zone fresh'] },
  { canonicalName: 'Panda', domain: 'panda.sa', branches: ['SA'], icon: 'site', aliases: ['panda', 'panda retail', 'hyperpanda', 'panda hypermarket', 'بنده للتجزئة', 'هايبر بنده', 'هايبربنده'] },
  { canonicalName: 'Tamimi Markets', domain: 'tamimimarkets.com', branches: true, aliases: ['tamimi markets', 'أسواق التميمي', 'اسواق التميمي'] },
  { canonicalName: 'Danube', domain: 'danube.sa', branches: ['SA'], aliases: ['danube hypermarket', 'danube supermarket', 'الدانوب هايبرماركت'] },
  { canonicalName: 'Othaim', domain: 'othaimmarkets.com', branches: true, aliases: ['othaim', 'othaim markets', 'al othaim', 'abdullah al othaim markets', 'أسواق العثيم', 'اسواق العثيم', 'أسواق عبدالله العثيم'] },
  { canonicalName: 'BinDawood', domain: 'bindawood.com', branches: true, aliases: ['bindawood', 'bin dawood'] },

  // Fuel
  { canonicalName: 'ADNOC', domain: 'adnoc.ae', branches: true, aliases: ['adnoc', 'adnoc distribution', 'adnoc station', 'adnoc oasis', 'adnoc fuel', 'adnoc dist', 'adnoc service station', 'أدنوك', 'ادنوك', 'أدنوك للتوزيع', 'ادنوك للتوزيع'] },
  { canonicalName: 'ENOC', domain: 'enoc.com', branches: true, aliases: ['enoc', 'enoc fuel', 'enoc pay', 'eppco', 'emirates petroleum', 'emirates petroleum com', 'emirates petroleum company', 'emirates petroleum products company', 'اينوك', 'إينوك'] },
  // Brandfetch has no logo for emarat.ae; Emarat's own app (App Store 1617993582).
  { canonicalName: 'Emarat', domain: 'emarat.ae', branches: true,
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/18/b6/9f/18b69fcf-ad81-6ef1-11c3-f82b5d8b3d78/AppIcon-0-0-1x_U007emarketing-0-8-0-sRGB-85-220.png/256x256bb.jpg',
    aliases: ['emarat', 'emarat station', 'emarat petrol', 'emarat fuel', 'emirates general petroleum', 'emirates general petroleum corporation'] },
  { canonicalName: 'Aramco', domain: 'aramco.com', branches: true, aliases: ['aramco', 'saudi aramco', 'أرامكو', 'ارامكو', 'أرامكو السعودية', 'ارامكو السعودية'] },
  { canonicalName: 'Petromin', domain: 'petromin.com', branches: true, aliases: ['petromin', 'بترومين'] },
  { canonicalName: 'Aldrees', domain: 'aldrees.com', branches: true, aliases: ['aldrees', 'aldrees petroleum'] },

  // Telecoms, utilities, tolls and transit
  { canonicalName: 'Etisalat', domain: 'eand.com', aliases: ['etisalat', 'e&', 'e and', 'etisalat by e&', 'etisalat by e and', 'etisalat.ae', 'etisalat mobile app', 'اتصالات الإمارات', 'اتصالات الامارات'] },
  { canonicalName: 'du', domain: 'du.ae', aliases: ['du', 'du.ae', 'du telecom', 'du mobile', 'du prepaid', 'du postpaid', 'emirates integrated telecom', 'emirates integrated telecommunications'] },
  // Brandfetch has no logo for virginmobile.ae (App Store 1198503948).
  { canonicalName: 'Virgin Mobile', domain: 'virginmobile.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/c1/d5/75/c1d575d5-9c9d-465c-0702-3bd5c89513aa/AppIcon-0-0-1x_U007emarketing-0-7-0-85-220.png/256x256bb.jpg',
    aliases: ['virgin mobile', 'فيرجن موبايل'] },
  // Brandfetch's DEWA mark is a small lockup with text; its own App Store app's icon (App Store 364928325).
  { canonicalName: 'DEWA', domain: 'dewa.gov.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/0e/ac/cb/0eaccb16-684e-4663-3ed8-85de4794843b/AppIcon-0-0-1x_U007epad-0-1-0-sRGB-85-220.png/256x256bb.jpg',
    aliases: ['dewa', 'dewa bill', 'dewa.gov.ae', 'dubai electricity', 'dubai electricity and water', 'dubai electricity and water authority', 'dubai electricity & water authority', 'هيئة كهرباء ومياه دبي'] },
  { canonicalName: 'SEWA', domain: 'sewa.gov.ae', aliases: ['sewa', 'sewa bill', 'sewa.gov.ae', 'sharjah electricity', 'sharjah electricity and water authority', 'sharjah electricity water and gas authority', 'sharjah electricity & water authority', 'سيوا', 'هيئة كهرباء ومياه وغاز الشارقة'] },
  // ADDC and AADC now bill as TAQA Distribution; Brandfetch has no logo for addc.ae or aadc.ae.
  { canonicalName: 'TAQA Distribution', domain: 'taqa.com', aliases: ['taqa', 'taqa distribution', 'addc', 'addc bill', 'abu dhabi distribution', 'abu dhabi distribution company', 'aadc', 'aadc bill', 'al ain distribution', 'al ain distribution company'] },
  // Brandfetch's Etihad WE mark is a small lockup with text; its own App Store app's icon (App Store 880606146).
  { canonicalName: 'Etihad Water & Electricity', domain: 'etihadwe.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/bf/86/4d/bf864d38-7832-a28a-ad65-b9abcf434ffc/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['etihad we', 'etihad water and electricity', 'etihad water & electricity', 'fewa'] },
  { canonicalName: 'Empower', domain: 'empower.ae', aliases: ['empower', 'empower energy', 'empower energy solutions', 'emirates central cooling'] },
  // Brandfetch has no logo for salik.ae; Salik's own app (App Store 912158362).
  { canonicalName: 'Salik', domain: 'salik.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/73/6f/40/736f403e-afc2-c1c1-5029-7df52166e2e0/AppIcon-0-0-1x_U007emarketing-0-11-0-85-220.png/256x256bb.jpg',
    aliases: ['salik', 'salik recharge', 'salik top up', 'salik topup', 'salik top-up', 'salik toll', 'salik toll gate', 'salik company', 'سالك دبي', 'تعبئة رصيد سالك'] },
  { canonicalName: 'RTA', domain: 'rta.ae', aliases: ['rta', 'roads and transport authority', 'roads & transport authority', 'rta parking', 'mparking', 'rta smart', 'هيئة الطرق والمواصلات', 'هيئة الطرق والمواصلات بدبي'] },
  // nol is RTA's fare card; its own app's icon (App Store 1541976471).
  { canonicalName: 'nol', domain: 'rta.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/80/ff/58/80ff58f4-eee4-deb8-88cc-312cc3f4efdf/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
    aliases: ['nol', 'nol card', 'nol pay', 'nol topup', 'nol top up', 'nol top-up', 'nol recharge'] },
  { canonicalName: 'stc', domain: 'stc.com.sa', aliases: ['stc', 'mystc', 'saudi telecom', 'شركة الاتصالات السعودية', 'الاتصالات السعودية'] },
  { canonicalName: 'Mobily', domain: 'mobily.com.sa', aliases: ['mobily', 'موبايلي'] },
  { canonicalName: 'Zain', domain: 'zain.com', aliases: ['zain telecom', 'zain bahrain', 'zain jordan', 'zain iraq', 'زين السعودية', 'زين الكويت', 'زين الأردن', 'زين الاردن', 'zain kuwait', 'zain jo'] },
  { canonicalName: 'Saudi Electricity', domain: 'se.com.sa', aliases: ['saudi electricity', 'saudi electricity company', 'الشركة السعودية للكهرباء'] },

  // Cafes and quick-service restaurants
  { canonicalName: 'Starbucks', domain: 'starbucks.com', branches: true, aliases: ['starbucks', 'starbucks coffee', 'ستاربكس', 'ستار بكس'] },
  // Brandfetch has only the COSTA wordmark; its own App Store app's icon (App Store 578627826).
  { canonicalName: 'Costa Coffee', domain: 'costa.co.uk',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/dd/b4/9d/ddb49df5-0015-e16c-84eb-a37099542082/AppIcon-0-0-1x_U007epad-0-11-0-0-85-220.png/256x256bb.jpg',
    aliases: ['costa', 'costa coffee', 'كوستا كوفي'] },
  { canonicalName: 'Tim Hortons', domain: 'timhortons.com', branches: true, aliases: ['tim hortons', 'timhortons', 'تيم هورتنز'] },
  { canonicalName: "McDonald's", domain: 'mcdonalds.com', branches: true, aliases: ["mcdonald's", 'mcdonald’s', 'mcdonalds', 'mc donalds', 'ماكدونالدز', 'ماكدونالدز السعودية', 'ماكدونالدز الإمارات'] },
  { canonicalName: 'KFC', domain: 'kfc.com', branches: true, aliases: ['kfc', 'كنتاكي', 'دجاج كنتاكي'] },
  { canonicalName: 'Burger King', domain: 'bk.com', branches: true, aliases: ['burger king', 'برجر كنج', 'برغر كينغ', 'برجر كينج'] },
  { canonicalName: 'Shake Shack', domain: 'shakeshack.com', aliases: ['shake shack'] },
  { canonicalName: 'Five Guys', domain: 'fiveguys.com', aliases: ['five guys'] },
  { canonicalName: 'Pizza Hut', domain: 'pizzahut.com', aliases: ['pizza hut', 'بيتزا هت'] },
  { canonicalName: "Domino's", domain: 'dominos.com', aliases: ["domino's", 'dominos', "domino's pizza", 'dominos pizza', 'دومينوز', 'دومينوز بيتزا'] },
  { canonicalName: 'Subway', domain: 'subway.com', aliases: ['subway'] },
  { canonicalName: "Hardee's", domain: 'hardees.com', aliases: ["hardee's", 'hardees'] },
  { canonicalName: "Papa John's", domain: 'papajohns.com', aliases: ["papa john's", 'papa johns'] },
  { canonicalName: "Dunkin'", domain: 'dunkindonuts.com', aliases: ['dunkin', "dunkin'", 'dunkin donuts', "dunkin' donuts", 'دانكن دونتس'] },
  { canonicalName: 'Krispy Kreme', domain: 'krispykreme.com', icon: 'site', aliases: ['krispy kreme'] },
  { canonicalName: 'Caribou Coffee', domain: 'cariboucoffee.com', aliases: ['caribou coffee', 'caribou'] },
  { canonicalName: 'Al Baik', domain: 'albaik.com', aliases: ['albaik', 'al baik', 'البيك', 'مطاعم البيك'] },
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
  { canonicalName: 'IKEA', domain: 'ikea.com', branches: true, aliases: ['ikea', 'ايكيا', 'إيكيا'] },
  { canonicalName: 'ACE', domain: 'aceuae.com', aliases: ['ace', 'ace hardware'] },
  { canonicalName: 'Sharaf DG', domain: 'sharafdg.com', branches: true, aliases: ['sharaf dg', 'sharafdg', 'sharaf dg llc', 'شرف دي جي'] },
  { canonicalName: 'Jumbo', domain: 'jumbo.ae', aliases: ['jumbo electronics'] },
  // Brandfetch has no logo for emaxme.com, and Emax's App Store icon carries anniversary art: its site icon.
  { canonicalName: 'Emax', domain: 'emaxme.com', icon: 'site',
    aliases: ['emax', 'emax electronics'] },
  { canonicalName: 'Virgin Megastore', domain: 'virginmegastore.ae', aliases: ['virgin megastore'] },
  // Brandfetch has no logo for centrepointstores.com; centrepoint.com is another company (App Store 1161310479).
  { canonicalName: 'Centrepoint', domain: 'centrepointstores.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/e6/e0/ec/e6e0eca6-cbdf-b3e6-c40d-a9fef1b95beb/AppIcon-1x_U007emarketing-0-8-0-85-220-0.png/256x256bb.jpg',
    aliases: ['centrepoint', 'centre point', 'centrepoint stores', 'سنتر بوينت', 'سنتربوينت'] },
  { canonicalName: 'Max', domain: 'maxfashion.com', aliases: ['max', 'max fashion', 'max stores'] },
  { canonicalName: 'Home Centre', domain: 'homecentre.com', aliases: ['home centre', 'homecentre', 'home center', 'هوم سنتر'] },
  // Brandfetch has no logo for splashfashions.com (App Store 1157403562).
  { canonicalName: 'Splash', domain: 'splashfashions.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/2a/db/e1/2adbe152-3d16-6ae1-471c-6bf687ca538a/AppIcon-1x_U007emarketing-0-9-0-85-220-0.png/256x256bb.jpg',
    aliases: ['splash', 'splash fashion', 'splash fashions'] },
  { canonicalName: 'H&M', domain: 'hm.com', aliases: ['h&m', 'h & m', 'h and m', 'hm.com'] },
  { canonicalName: 'Zara', domain: 'zara.com', aliases: ['zara'] },
  // Brandfetch has no logo for namshi.com (App Store 840127349).
  { canonicalName: 'Namshi', domain: 'namshi.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/8c/98/bd/8c98bdfd-8246-47da-4a26-52aa229c57e6/AppIcon-0-0-1x_U007epad-0-1-85-220.png/256x256bb.jpg',
    aliases: ['namshi', 'namshi.com', 'نمشي'] },
  { canonicalName: 'Ounass', domain: 'ounass.com', aliases: ['ounass'] },
  { canonicalName: 'Apple', domain: 'apple.com', aliases: ['apple', 'apple.com', 'apple.com/bill', 'apple services', 'itunes', 'itunes.com', 'itunes.com/bill', 'icloud', 'apple music', 'apple tv', 'apple one'] },
  { canonicalName: 'Dubai Duty Free', domain: 'dubaidutyfree.com', aliases: ['dubai duty free'] },
  { canonicalName: 'Decathlon', domain: 'decathlon.com', aliases: ['decathlon'] },
  { canonicalName: 'SHEIN', domain: 'shein.com', icon: 'site', aliases: ['shein', 'shein.com', 'شي ان', 'شي إن'] },
  { canonicalName: 'Temu', domain: 'temu.com', aliases: ['temu', 'temu.com', 'تيمو'] },
  { canonicalName: 'AliExpress', domain: 'aliexpress.com', icon: 'site', aliases: ['aliexpress', 'aliexpress.com', 'علي اكسبرس', 'علي إكسبريس'] },
  { canonicalName: 'Jarir', domain: 'jarir.com', branches: true, aliases: ['jarir', 'jarir bookstore', 'مكتبة جرير'] },
  { canonicalName: 'eXtra', domain: 'extra.com', aliases: ['extra stores', 'extra.com', 'united electronics'] },
  { canonicalName: 'Sephora', domain: 'sephora.com', aliases: ['sephora'] },
  { canonicalName: 'Bath & Body Works', domain: 'bathandbodyworks.com', aliases: ['bath & body works', 'bath and body works'] },
  { canonicalName: 'Nike', domain: 'nike.com', aliases: ['nike', 'نايك'] },
  { canonicalName: 'adidas', domain: 'adidas.com', aliases: ['adidas', 'أديداس', 'اديداس'] },
  { canonicalName: 'Uniqlo', domain: 'uniqlo.com', aliases: ['uniqlo'] },
  { canonicalName: 'Marks & Spencer', domain: 'marksandspencer.com', branches: true, aliases: ['marks & spencer', 'marks and spencer', 'm&s', 'm and s', 'm&s simply food', 'm and s simply food', 'ماركس اند سبنسر'] },

  // Pharmacies
  { canonicalName: 'Aster Pharmacy', domain: 'asterpharmacy.ae', aliases: ['aster pharmacy', 'صيدلية استر', 'صيدلية أستر'] },
  { canonicalName: 'Life Pharmacy', domain: 'lifepharmacy.com', aliases: ['life pharmacy', 'صيدلية لايف'] },
  { canonicalName: 'Boots', domain: 'boots.com', aliases: ['boots', 'boots pharmacy'] },
  // Brandfetch has no logo for binsina.ae (App Store 1633403246).
  { canonicalName: 'BinSina', domain: 'binsina.ae',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/5e/1c/c4/5e1cc4a7-b57e-4d0f-e616-0fce5901816f/AppIcon-0-0-1x_U007emarketing-0-8-0-0-85-220.png/256x256bb.jpg',
    aliases: ['binsina', 'bin sina', 'binsina pharmacy'] },
  { canonicalName: 'Nahdi', domain: 'nahdi.sa', branches: true, aliases: ['nahdi', 'nahdi pharmacy', 'al nahdi', 'nahdi medical', 'صيدلية النهدي', 'صيدليات النهدي'] },
  { canonicalName: 'Al-Dawaa', domain: 'al-dawaa.com', branches: true, aliases: ['al dawaa', 'al-dawaa', 'aldawaa', 'al dawaa pharmacy', 'al-dawaa pharmacy'] },

  // Streaming, software and subscriptions
  { canonicalName: 'Netflix', domain: 'netflix.com', aliases: ['netflix', 'netflix.com', 'نتفليكس', 'نتفلكس'] },
  { canonicalName: 'Spotify', domain: 'spotify.com', aliases: ['spotify', 'spotify ab', 'spotify.com', 'spotify premium', 'سبوتيفاي'] },
  { canonicalName: 'Anghami', domain: 'anghami.com', aliases: ['anghami', 'anghami plus', 'أنغامي', 'انغامي'] },
  { canonicalName: 'OSN+', domain: 'osnplus.com', aliases: ['osn', 'osn+', 'osn plus', 'osnplus'] },
  // Brandfetch shows the MBC Group mark for shahid.mbc.net; Shahid's own app (App Store 879915134).
  { canonicalName: 'Shahid', domain: 'shahid.mbc.net',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/d4/d1/79/d4d179c9-e761-203c-1d5b-529084d3a80c/AppIcon-0-0-1x_U007emarketing-0-0-0-11-0-0-85-220.png/256x256bb.jpg',
    aliases: ['shahid', 'shahid vip', 'mbc shahid', 'شاهد vip', 'شاهد في آي بي'] },
  { canonicalName: 'YouTube', domain: 'youtube.com', aliases: ['youtube', 'youtube premium', 'youtube music', 'google youtube', 'youtubepremium', 'يوتيوب', 'يوتيوب بريميوم'] },
  { canonicalName: 'Google', domain: 'google.com', aliases: ['google', 'google one', 'google play', 'google storage', 'google gemini', 'google workspace', 'google cloud', 'google ads', 'google domains', 'google tv', 'google fi'] },
  { canonicalName: 'OpenAI', domain: 'openai.com', aliases: ['openai', 'chatgpt', 'chatgpt plus', 'chatgpt subscription', 'openai *chatgpt', 'openai *chatgpt subscr', 'openai chatgpt'] },
  { canonicalName: 'Claude', domain: 'claude.ai', aliases: ['claude', 'claude.ai', 'claude ai', 'claude.ai subscription'] },
  { canonicalName: 'Anthropic', domain: 'anthropic.com', aliases: ['anthropic'] },
  { canonicalName: 'Microsoft', domain: 'microsoft.com', aliases: ['microsoft', 'microsoft*store', 'microsoft *store', 'microsoft store', 'microsoft 365', 'office 365', 'msft'] },
  { canonicalName: 'Xbox', domain: 'xbox.com', aliases: ['xbox', 'xbox game pass', 'microsoft*xbox', 'microsoft xbox', 'xbox live', 'اكس بوكس', 'إكس بوكس'] },
  { canonicalName: 'PlayStation', domain: 'playstation.com', aliases: ['playstation', 'playstation plus', 'playstation network', 'sony playstation', 'psn', 'بلايستيشن', 'بلاي ستيشن'] },
  { canonicalName: 'Steam', domain: 'steampowered.com', aliases: ['steam', 'steamgames.com', 'steam purchase', 'steampowered.com'] },
  { canonicalName: 'Disney+', domain: 'disneyplus.com', aliases: ['disney+', 'disney plus', 'disneyplus', 'ديزني بلس'] },
  { canonicalName: 'STARZPLAY', domain: 'starzplay.com', aliases: ['starzplay', 'starz play'] },
  { canonicalName: 'Adobe', domain: 'adobe.com', aliases: ['adobe', 'adobe systems', 'adobe inc'] },
  { canonicalName: 'Canva', domain: 'canva.com', icon: 'site', aliases: ['canva', 'كانفا'] },
  { canonicalName: 'LinkedIn', domain: 'linkedin.com', aliases: ['linkedin', 'linkedin premium'] },
  { canonicalName: 'TOD', domain: 'tod.tv', aliases: ['tod tv', 'tod.tv'] },

  // Travel
  { canonicalName: 'Emirates', domain: 'emirates.com', aliases: ['emirates', 'emirates airline', 'emirates airlines', 'emirates.com', 'emirates skywards', 'طيران الإمارات', 'طيران الامارات'] },
  { canonicalName: 'flydubai', domain: 'flydubai.com', aliases: ['flydubai', 'فلاي دبي'] },
  // Brandfetch has only the ETIHAD wordmark; its own App Store app's icon (App Store 988860942).
  { canonicalName: 'Etihad', domain: 'etihad.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/36/4f/67/364f67c2-d440-abc7-c210-597d8c9609e1/AppIcon-0-0-1x_U007ephone-0-1-0-85-220.png/256x256bb.jpg',
    aliases: ['etihad airways', 'etihad.com', 'طيران الاتحاد'] },
  // Brandfetch has only the AirArabia wordmark; its own App Store app's icon (App Store 668515002).
  { canonicalName: 'Air Arabia', domain: 'airarabia.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/be/f9/79/bef979e3-f5da-b97c-137b-fc029215e95f/AppIcon-0-0-1x_U007emarketing-0-8-0-0-85-220.png/256x256bb.jpg',
    aliases: ['air arabia', 'airarabia', 'العربية للطيران'] },
  { canonicalName: 'Booking.com', domain: 'booking.com', aliases: ['booking.com', 'booking com'] },
  { canonicalName: 'Airbnb', domain: 'airbnb.com', aliases: ['airbnb'] },
  { canonicalName: 'Saudia', domain: 'saudia.com', aliases: ['saudia', 'saudia airlines', 'الخطوط السعودية', 'الخطوط الجوية العربية السعودية'] },
  { canonicalName: 'flynas', domain: 'flynas.com', aliases: ['flynas', 'طيران ناس'] },
  { canonicalName: 'flyadeal', domain: 'flyadeal.com', aliases: ['flyadeal'] },
  { canonicalName: 'Qatar Airways', domain: 'qatarairways.com', aliases: ['qatar airways', 'الخطوط الجوية القطرية', 'الخطوط القطرية'] },
  { canonicalName: 'Agoda', domain: 'agoda.com', aliases: ['agoda', 'agoda.com'] },

  // Cinemas and gyms
  // Brandfetch has no logo for voxcinemas.com (App Store 669495038).
  { canonicalName: 'VOX Cinemas', domain: 'voxcinemas.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/e2/80/ab/e280abf2-6828-2ba3-3a4c-32c542a32120/AppIcon-0-0-1x_U007epad-0-1-0-sRGB-85-220.png/256x256bb.jpg',
    aliases: ['vox', 'vox cinemas', 'vox cinema', 'فوكس سينما', 'فوكس سينماز'] },
  { canonicalName: 'Reel Cinemas', domain: 'reelcinemas.com', aliases: ['reel cinemas', 'reel cinema', 'ريل سينما'] },
  { canonicalName: 'Novo Cinemas', domain: 'novocinemas.com', aliases: ['novo cinemas', 'novo cinema'] },
  { canonicalName: 'Roxy Cinemas', domain: 'theroxycinemas.com', aliases: ['roxy cinemas', 'roxy cinema'] },
  // Brandfetch has no logo for muvicinemas.com (App Store 1482746718).
  { canonicalName: 'muvi Cinemas', domain: 'muvicinemas.com',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/ca/ea/ae/caeaae39-2f1b-1f23-dc85-0a3591a30c22/AppIcon-0-0-1x_U007emarketing-0-11-0-0-85-220.png/256x256bb.jpg',
    aliases: ['muvi', 'muvi cinemas'] },
  { canonicalName: 'Fitness First', domain: 'fitnessfirstme.com', aliases: ['fitness first', 'فيتنس فيرست'] },
  { canonicalName: 'GymNation', domain: 'gymnation.com', aliases: ['gymnation', 'gym nation'] },
  { canonicalName: "Gold's Gym", domain: 'goldsgym.com', aliases: ["gold's gym", 'golds gym'] },

  // Services, exchange houses and property
  { canonicalName: 'dubizzle', domain: 'dubizzle.com', icon: 'site', aliases: ['dubizzle'] },
  { canonicalName: 'Aramex', domain: 'aramex.com', aliases: ['aramex', 'أرامكس', 'ارامكس'] },
  { canonicalName: 'Al Ansari Exchange', domain: 'alansariexchange.com', aliases: ['al ansari exchange', 'alansari exchange', 'الأنصاري للصرافة', 'الانصاري للصرافة'] },
  { canonicalName: 'Lulu Exchange', domain: 'luluexchange.com', aliases: ['lulu exchange', 'lulu money', 'lulu international exchange', 'لولو للصرافة'] },
  { canonicalName: 'Emaar', domain: 'emaar.com', aliases: ['emaar', 'emaar properties', 'emaar malls'] },

  // Outside the UAE and Saudi Arabia: brands whose card descriptor or
  // Brandfetch profile leads the search astray, found by the worldwide eval
  // (docs/1.0.2-logo-global-eval.md) and checked by eye. `countries` limits a
  // name that is another business elsewhere.
  { canonicalName: 'Forever 21', domain: 'forever21.com', aliases: ['forever 21', 'forever21', 'forever xxi'] },
  { canonicalName: 'Walmart', domain: 'walmart.com', branches: true, aliases: ['walmart', 'wal-mart', 'wal mart', 'walmart.com', 'wm supercenter', 'walmart supercenter', 'wal-mart supercenter', 'وول مارت'] },
  { canonicalName: 'Costco', domain: 'costco.com', branches: true, aliases: ['costco', 'costco whse', 'costco wholesale', 'costco.com'] },
  { canonicalName: 'Whole Foods Market', domain: 'wholefoodsmarket.com', aliases: ['whole foods', 'whole foods market', 'wholefds mkt', 'wholefds', 'wholefoods'] },
  { canonicalName: 'Glovo', domain: 'glovoapp.com', aliases: ['glovo', 'glovoapp', 'glovo app'] },
  { canonicalName: 'IndiGo', domain: 'goindigo.in', aliases: ['indigo', 'indigo airlines', 'interglobe aviation'], countries: ['IN'] },
  { canonicalName: 'Vivo', domain: 'vivo.com.br', aliases: ['vivo', 'telefonica vivo'], countries: ['BR'] },
  { canonicalName: 'Kmart', domain: 'kmart.com.au', aliases: ['kmart', 'kmart australia'], countries: ['AU'] },
  { canonicalName: 'WOQOD', domain: 'woqod.com', branches: true, aliases: ['woqod', 'qatar fuel'] },
  { canonicalName: 'SASCO', domain: 'sasco.com.sa', aliases: ['sasco'], countries: ['SA'] },
  // almeera.com.qa has no Brandfetch logo, so this keeps the letter instead of almeera.me's.
  { canonicalName: 'Al Meera', domain: 'almeera.com.qa', aliases: ['al meera', 'almeera'], countries: ['QA'] },
  { canonicalName: 'HyperOne', domain: 'hyperone.com.eg', branches: true, aliases: ['hyperone', 'hyper one'], countries: ['EG'] },
  // Gulf and Levant utilities, telecoms and chains
  { canonicalName: 'Kudu', domain: 'kudu.com.sa', aliases: ['kudu'], countries: ['SA'] },
  { canonicalName: 'SACO', domain: 'saco.sa', aliases: ['saco'], countries: ['SA'] },
  // Brandfetch's Kahramaa mark is a small lockup with text; its own App Store app's icon (App Store 595448187).
  { canonicalName: 'Kahramaa', domain: 'km.qa',
    logoUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/ba/04/b4/ba04b46d-981a-79a8-7a94-00dacfb3d39d/AppIcon-0-0-1x_U007emarketing-0-11-0-sRGB-85-220.png/256x256bb.jpg',
    aliases: ['kahramaa'] },
  { canonicalName: 'The Sultan Center', domain: 'sultan-center.com', aliases: ['the sultan center', 'sultan center', 'the sultan centre', 'sultan centre'] },
  { canonicalName: 'Batelco', domain: 'batelco.com', branches: true, aliases: ['batelco', 'beyon'] },
  { canonicalName: 'EWA', domain: 'ewa.bh', aliases: ['ewa', 'electricity and water authority'], countries: ['BH'] },
  { canonicalName: 'Omantel', domain: 'omantel.om', branches: true, aliases: ['omantel', 'oman telecommunications'] },
  { canonicalName: 'El Ezaby Pharmacy', domain: 'elezabypharmacy.com', aliases: ['el ezaby', 'el ezaby pharmacy', 'elezaby'] },
  { canonicalName: 'JEPCO', domain: 'jepco.com.jo', aliases: ['jepco', 'jordanian electric power'], countries: ['JO'] },
  // United Kingdom
  { canonicalName: 'Lidl', domain: 'lidl.com', branches: true, aliases: ['lidl', 'lidl gb', 'lidl uk', 'lidl dienstl', 'lidl stiftung'] },
  { canonicalName: 'ALDI', domain: 'aldi-sued.de', branches: true, aliases: ['aldi', 'aldi sued', 'aldi sud', 'aldi süd', 'aldi stores'], countries: ['GB', 'IE', 'US', 'AU', 'DE', 'AT', 'CH', 'IT', 'SI', 'HU'] },
  { canonicalName: 'TfL', domain: 'tfl.gov.uk', aliases: ['tfl', 'tfl travel ch', 'tfl travel charge', 'transport for london'] },
  { canonicalName: 'Three', domain: 'three.co.uk', aliases: ['three', 'three uk', 'three.co.uk', 'hutchison 3g'], countries: ['GB'] },
  { canonicalName: 'Wetherspoon', domain: 'jdwetherspoon.com', branches: true, icon: 'site', aliases: ['wetherspoon', 'wetherspoons', 'jd wetherspoon', 'j d wetherspoon'] },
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
  { canonicalName: 'REWE', domain: 'rewe.de', branches: true, aliases: ['rewe', 'rewe markt', 'rewe city'] },
  { canonicalName: 'EDEKA', domain: 'edeka.de', branches: true, aliases: ['edeka', 'edeka center'] },
  { canonicalName: 'dm', domain: 'dm.de', branches: true, icon: 'site', aliases: ['dm drogerie markt', 'dm-drogerie markt', 'dm drogeriemarkt', 'dm fil'] },
  { canonicalName: 'Deutsche Bahn', domain: 'bahn.de', aliases: ['db vertrieb', 'deutsche bahn', 'db fernverkehr', 'db bahn', 'db regio'] },
  { canonicalName: 'MediaMarkt', domain: 'mediamarkt.de', aliases: ['media markt', 'mediamarkt', 'media-markt'] },
  { canonicalName: 'Aral', domain: 'aral.de', aliases: ['aral'], countries: ['DE'] },
  { canonicalName: 'Netto', domain: 'netto-online.de', aliases: ['netto marken-discount', 'netto marken discount', 'netto filiale'] },
  { canonicalName: 'Lieferando', domain: 'lieferando.de', icon: 'site', aliases: ['lieferando', 'lieferando.de'] },
  { canonicalName: 'Dia', domain: 'dia.es', branches: ['ES'], aliases: ['dia', 'dia supermercados'], countries: ['ES'] },
  { canonicalName: 'Movistar', domain: 'movistar.es', aliases: ['movistar', 'telefonica movistar'], countries: ['ES'] },
  { canonicalName: 'Moeve', domain: 'cepsa.com', aliases: ['cepsa', 'moeve'] },
  { canonicalName: 'Eni', domain: 'eni.com', aliases: ['eni', 'enilive', 'eni live', 'agip eni'], countries: ['IT'] },
  { canonicalName: 'Kruidvat', domain: 'kruidvat.nl', branches: true, icon: 'site', aliases: ['kruidvat'] },
  { canonicalName: 'NS', domain: 'ns.nl', aliases: ['ns groep', 'ns reizigers', 'ns'], countries: ['NL'] },
  { canonicalName: 'Thuisbezorgd', domain: 'thuisbezorgd.nl', icon: 'site', aliases: ['thuisbezorgd', 'thuisbezorgd.nl'] },
  { canonicalName: 'Jumbo', domain: 'jumbo.com', icon: 'site', aliases: ['jumbo', 'jumbo supermarkten'], countries: ['NL', 'BE'] },
  { canonicalName: 'PLUS', domain: 'plus.nl', aliases: ['plus', 'plus supermarkt'], countries: ['NL'] },
  // India and Pakistan
  { canonicalName: 'Jio', domain: 'jio.com', branches: true, aliases: ['jio', 'reliance jio', 'jio prepaid', 'jiomart'] },
  { canonicalName: 'IRCTC', domain: 'irctc.co.in', aliases: ['irctc', 'irctc ticketing'] },
  { canonicalName: 'Ola', domain: 'olacabs.com', aliases: ['ola', 'ola cabs', 'olacabs'], countries: ['IN'] },
  { canonicalName: 'IndianOil', domain: 'iocl.com', branches: true, aliases: ['indian oil', 'indianoil', 'iocl'] },
  { canonicalName: 'Bharat Petroleum', domain: 'bharatpetroleum.in', aliases: ['bpcl', 'bharat petroleum'] },
  { canonicalName: 'Tata CLiQ', domain: 'tatacliq.com', aliases: ['tata cliq', 'tatacliq'] },
  { canonicalName: 'K-Electric', domain: 'ke.com.pk', aliases: ['k-electric', 'k electric', 'kelectric'] },
  { canonicalName: 'Imtiaz', domain: 'imtiaz.com.pk', branches: true, icon: 'site', aliases: ['imtiaz', 'imtiaz super market', 'imtiaz supermarket'], countries: ['PK'] },
  // Turkey and Latin America
  { canonicalName: 'ŞOK', domain: 'sokmarket.com.tr', branches: true, aliases: ['sok market', 'şok market', 'sok marketler', 'şok marketler'] },
  { canonicalName: '99', domain: '99app.com', aliases: ['99app', '99 app', '99 taxis', '99taxis'] },
  { canonicalName: 'OXXO', domain: 'oxxo.com', branches: ['MX', 'CO', 'PE', 'CL', 'BR'], aliases: ['oxxo', 'tiendas oxxo'], countries: ['MX', 'CO', 'PE', 'CL', 'BR'] },
  { canonicalName: 'CFE', domain: 'cfe.mx', aliases: ['cfe', 'comision federal de electricidad'], countries: ['MX'] },
  { canonicalName: 'Pemex', domain: 'pemex.com', branches: true, aliases: ['pemex'] },
  { canonicalName: 'Tiendas D1', domain: 'tiendasd1.com', branches: true, aliases: ['tiendas d1', 'd1'], countries: ['CO'] },
  { canonicalName: 'Plaza Vea', domain: 'plazavea.com.pe', branches: true, aliases: ['plaza vea', 'plazavea'] },
  { canonicalName: 'Wong', domain: 'wong.pe', aliases: ['wong', 'supermercados wong'], countries: ['PE'] },
  // Singapore
  { canonicalName: 'FairPrice', domain: 'fairprice.com.sg', branches: true, aliases: ['ntuc fairprice', 'fairprice', 'fairprice finest', 'fairprice xtra'] },
  { canonicalName: 'Shopee', domain: 'shopee.com', aliases: ['shopee', 'shopeepay', 'shopee pay'] },
  { canonicalName: 'Lazada', domain: 'lazada.com', icon: 'site', aliases: ['lazada'] },
  // Wordmarks on Brandfetch whose own site icon is the app icon people know (checked by eye).
  { canonicalName: 'Tesco', domain: 'tesco.com', branches: true, icon: 'site', aliases: ['tesco', 'tesco stores', 'tesco express', 'tesco extra', 'tesco metro', 'tesco.com'] },
  { canonicalName: 'Migros', domain: 'migros.com.tr', icon: 'site', aliases: ['migros', 'migros jet', 'migros sanal market'], countries: ['TR'] },
  { canonicalName: 'Yemeksepeti', domain: 'yemeksepeti.com', icon: 'site', aliases: ['yemeksepeti', 'yemek sepeti'] },
  { canonicalName: 'Zepto', domain: 'zepto.com', icon: 'site', aliases: ['zepto', 'zeptonow', 'zepto marketplace'] },
  { canonicalName: 'Nykaa', domain: 'nykaa.com', icon: 'site', aliases: ['nykaa', 'nykaa fashion', 'fsn e-commerce'] },
  { canonicalName: 'iFood', domain: 'ifood.com.br', icon: 'site', aliases: ['ifood', 'ifood.com.br'] },
  { canonicalName: 'Liverpool', domain: 'liverpool.com.mx', icon: 'site', aliases: ['liverpool', 'el puerto de liverpool'], countries: ['MX'] },
  { canonicalName: 'Myntra', domain: 'myntra.com', icon: 'site', aliases: ['myntra', 'myntra designs'] },
  { canonicalName: 'Cold Storage', domain: 'coldstorage.com.sg', icon: 'site', aliases: ['cold storage', 'cold storage singapore'], countries: ['SG'] },
  { canonicalName: 'Guardian', domain: 'guardian.com.sg', icon: 'site', aliases: ['guardian health', 'guardian pharmacy', 'guardian health & beauty'], countries: ['SG'] },

  // Exact matches from the worldwide evaluation, limited by region where
  // the name or preferred domain differs by country. No branch inference.
  // Gulf, Egypt and Jordan
  { canonicalName: 'Herfy', domain: 'herfy.com', aliases: ['herfy', 'هرفي'], countries: ['SA'] },
  { canonicalName: 'Ooredoo', domain: 'ooredoo.com', aliases: ['ooredoo', 'ooredoo qatar', 'ooredoo kuwait', 'ooredoo oman', 'أوريدو', 'اوريدو'] },
  { canonicalName: 'Vodafone', domain: 'vodafone.com', aliases: ['vodafone', 'vodafone uk', 'vodafone qatar', 'vodafone egypt', 'فودافون', 'فودافون مصر', 'فودافون قطر'] },
  { canonicalName: 'Orange', domain: 'orange.com', aliases: ['orange egypt', 'orange jordan'], countries: ['EG', 'JO'] },
  { canonicalName: 'Emirates Hospitals Group', domain: 'emirateshospitals.ae', aliases: ['emirates hospitals group'], countries: ['AE'] },
  { canonicalName: 'Snoonu', domain: 'snoonu.com', aliases: ['snoonu', 'سنونو'], countries: ['QA'] },
  { canonicalName: 'Xcite', domain: 'xcite.com', aliases: ['xcite'], countries: ['KW'] },
  { canonicalName: 'Kuwait Airways', domain: 'kuwaitairways.com', aliases: ['kuwait airways', 'الخطوط الجوية الكويتية'] },
  { canonicalName: 'Gulf Air', domain: 'gulfair.com', aliases: ['gulf air', 'طيران الخليج'] },
  { canonicalName: 'Oman Air', domain: 'omanair.com', aliases: ['oman air', 'الطيران العماني'] },
  { canonicalName: 'Shell', domain: 'shell.com', aliases: ['shell', 'shell oil', 'shell oman'], countries: ['US', 'GB', 'OM'] },
  { canonicalName: 'Fawry', domain: 'fawry.com', aliases: ['fawry', 'فوري'], countries: ['EG'] },
  { canonicalName: 'Breadfast', domain: 'breadfast.com', aliases: ['breadfast', 'بريدفاست'], countries: ['EG'] },
  { canonicalName: 'Seoudi Supermarket', domain: 'seoudisupermarket.com', aliases: ['seoudi supermarket'], countries: ['EG'] },
  { canonicalName: 'Swvl', domain: 'swvl.com', aliases: ['swvl', 'سويفل'], countries: ['EG'] },
  { canonicalName: 'Umniah', domain: 'umniah.com', aliases: ['umniah', 'أمنية للاتصالات'], countries: ['JO'] },
  { canonicalName: 'Royal Jordanian', domain: 'royaljordanian.com', aliases: ['royal jordanian', 'الملكية الأردنية', 'الملكية الاردنية'] },
  // United Kingdom
  { canonicalName: "Sainsbury's", domain: 'sainsburys.co.uk', aliases: ["sainsbury's", 'sainsburys'], countries: ['GB'] },
  { canonicalName: 'BP', domain: 'bp.com', aliases: ['bp'], countries: ['GB'] },
  { canonicalName: 'EE', domain: 'ee.co.uk', aliases: ['ee', 'ee limited'], countries: ['GB'] },
  { canonicalName: 'O2', domain: 'o2.co.uk', aliases: ['o2'], countries: ['GB'] },
  { canonicalName: 'Barclaycard', domain: 'barclaycard.co.uk', aliases: ['barclaycard'], countries: ['GB'] },
  { canonicalName: 'Monzo', domain: 'monzo.com', aliases: ['monzo'], countries: ['GB'] },
  { canonicalName: 'Costa Cruises', domain: 'costacruises.com', aliases: ['costa cruises'], countries: ['GB'] },
  { canonicalName: 'Tesco Bank', domain: 'tescobank.com', aliases: ['tesco bank'], countries: ['GB'] },
  { canonicalName: 'Asda', domain: 'asda.com', aliases: ['asda'], countries: ['GB'] },
  { canonicalName: 'Morrisons', domain: 'morrisons.com', aliases: ['morrisons'], countries: ['GB'] },
  { canonicalName: 'Co-op', domain: 'coop.co.uk', aliases: ['co-op group'], countries: ['GB'] },
  { canonicalName: 'Superdrug', domain: 'superdrug.com', aliases: ['superdrug'], countries: ['GB'] },
  { canonicalName: 'Greggs', domain: 'greggs.com', aliases: ['greggs'], countries: ['GB'] },
  { canonicalName: 'Pret A Manger', domain: 'pretamanger.com', aliases: ['pret a manger'] },
  { canonicalName: 'Caffè Nero', domain: 'caffenero.com', aliases: ['caffe nero', 'caffè nero'] },
  { canonicalName: 'Just Eat', domain: 'just-eat.co.uk', aliases: ['just eat.co.uk', 'just-eat.co.uk', 'just eat'], countries: ['GB'] },
  { canonicalName: 'Trainline', domain: 'trainline.com', aliases: ['trainline', 'the trainline'], countries: ['GB'] },
  { canonicalName: 'Argos', domain: 'argos.co.uk', aliases: ['argos'], countries: ['GB'] },
  { canonicalName: 'Currys', domain: 'currys.co.uk', aliases: ['currys'], countries: ['GB'] },
  { canonicalName: 'Primark', domain: 'primark.com', aliases: ['primark'] },
  { canonicalName: 'Next', domain: 'next.co.uk', aliases: ['next retail'], countries: ['GB'] },
  { canonicalName: 'Esso', domain: 'esso.com', aliases: ['esso'], countries: ['GB', 'CA'] },
  { canonicalName: 'British Gas', domain: 'britishgas.co.uk', aliases: ['british gas'], countries: ['GB'] },
  { canonicalName: 'Octopus Energy', domain: 'octopus.energy', aliases: ['octopus energy'], countries: ['GB'] },
  { canonicalName: 'Thames Water', domain: 'thameswater.co.uk', aliases: ['thames water'], countries: ['GB'] },
  { canonicalName: 'Sky', domain: 'sky.com', aliases: ['sky digital'], countries: ['GB'] },
  { canonicalName: 'eBay', domain: 'ebay.com', aliases: ['ebay', 'ebay.com'] },
  { canonicalName: 'Royal Mail', domain: 'royalmail.com', aliases: ['royal mail'], countries: ['GB'] },
  { canonicalName: 'Bella Italia', domain: 'bellaitalia.co.uk', aliases: ['bella italia'], countries: ['GB'] },
  // United States and Canada
  { canonicalName: 'Target', domain: 'target.com', aliases: ['target'], countries: ['US'] },
  { canonicalName: 'Chase', domain: 'chase.com', aliases: ['chase credit crd autopay', 'chase credit card'], countries: ['US'] },
  { canonicalName: 'Panda Express', domain: 'pandaexpress.com', aliases: ['panda express'], countries: ['US'] },
  { canonicalName: 'Kroger', domain: 'kroger.com', aliases: ['kroger'], countries: ['US'] },
  { canonicalName: 'Safeway', domain: 'safeway.com', aliases: ['safeway'], countries: ['US'] },
  { canonicalName: "Trader Joe's", domain: 'traderjoes.com', aliases: ["trader joe's", 'trader joe s', 'trader joes'], countries: ['US'] },
  { canonicalName: 'CVS Pharmacy', domain: 'cvs.com', aliases: ['cvs/pharmacy', 'cvs pharmacy', 'cvs'], countries: ['US'] },
  { canonicalName: 'Walgreens', domain: 'walgreens.com', aliases: ['walgreens'], countries: ['US'] },
  { canonicalName: 'Chipotle', domain: 'chipotle.com', aliases: ['chipotle', 'chipotle mexican grill'], countries: ['US', 'CA', 'GB'] },
  { canonicalName: 'DoorDash', domain: 'doordash.com', aliases: ['doordash', 'door dash'] },
  { canonicalName: 'Lyft', domain: 'lyft.com', aliases: ['lyft'], countries: ['US', 'CA'] },
  { canonicalName: 'Hulu', domain: 'hulu.com', aliases: ['hulu'], countries: ['US'] },
  { canonicalName: 'Chevron', domain: 'chevron.com', aliases: ['chevron'], countries: ['US'] },
  { canonicalName: 'ExxonMobil', domain: 'exxonmobil.com', aliases: ['exxonmobil', 'exxon mobil'] },
  { canonicalName: 'The Home Depot', domain: 'homedepot.com', aliases: ['home depot', 'the home depot'], countries: ['US', 'CA', 'MX'] },
  { canonicalName: 'Best Buy', domain: 'bestbuy.com', aliases: ['best buy'], countries: ['US', 'CA'] },
  { canonicalName: 'Verizon', domain: 'verizon.com', aliases: ['verizon', 'verizon wrls', 'verizon wireless'], countries: ['US'] },
  { canonicalName: 'T-Mobile', domain: 't-mobile.com', aliases: ['t-mobile', 't mobile'], countries: ['US'] },
  { canonicalName: 'Venmo', domain: 'venmo.com', aliases: ['venmo'], countries: ['US'] },
  { canonicalName: 'Blue Bottle Coffee', domain: 'bluebottlecoffee.com', aliases: ['blue bottle coffee'] },
  { canonicalName: 'Taco Bell', domain: 'tacobell.com', aliases: ['taco bell'] },
  { canonicalName: 'Panera Bread', domain: 'panerabread.com', aliases: ['panera bread'], countries: ['US', 'CA'] },
  { canonicalName: '7-Eleven', domain: '7-eleven.com', aliases: ['7-eleven', '7 eleven'] },
  { canonicalName: 'Etsy', domain: 'etsy.com', aliases: ['etsy', 'etsy.com'] },
  { canonicalName: 'United Airlines', domain: 'united.com', aliases: ['united airlines'] },
  { canonicalName: 'Motel 6', domain: 'motel6.com', aliases: ['motel 6'], countries: ['US', 'CA'] },
  { canonicalName: 'Loblaws', domain: 'loblaws.ca', aliases: ['loblaws'], countries: ['CA'] },
  { canonicalName: 'Shoppers Drug Mart', domain: 'shoppersdrugmart.ca', aliases: ['shoppers drug mart'], countries: ['CA'] },
  { canonicalName: 'Canadian Tire', domain: 'canadiantire.ca', aliases: ['canadian tire'], countries: ['CA'] },
  { canonicalName: 'Bell Canada', domain: 'bell.ca', aliases: ['bell canada'], countries: ['CA'] },
  // Europe
  { canonicalName: 'Orange France', domain: 'orange.fr', aliases: ['orange sa', 'orange france'], countries: ['FR'] },
  { canonicalName: 'Monoprix', domain: 'monoprix.fr', aliases: ['monoprix'], countries: ['FR'] },
  { canonicalName: 'E.Leclerc', domain: 'e.leclerc', aliases: ['e.leclerc', 'e leclerc'], countries: ['FR'] },
  { canonicalName: 'Auchan', domain: 'auchan.fr', aliases: ['auchan'], countries: ['FR'] },
  { canonicalName: 'Fnac', domain: 'fnac.com', aliases: ['fnac'], countries: ['FR', 'ES'] },
  { canonicalName: 'SNCF', domain: 'sncf.com', aliases: ['sncf', 'sncf connect'], countries: ['FR'] },
  { canonicalName: 'RATP', domain: 'ratp.fr', aliases: ['ratp'], countries: ['FR'] },
  { canonicalName: 'TotalEnergies', domain: 'totalenergies.com', aliases: ['totalenergies', 'total energies'] },
  { canonicalName: 'Rossmann', domain: 'rossmann.de', aliases: ['rossmann'], countries: ['DE'] },
  { canonicalName: 'Kaufland', domain: 'kaufland.de', aliases: ['kaufland'], countries: ['DE'] },
  { canonicalName: 'Telekom Deutschland', domain: 'telekom.de', aliases: ['telekom deutschland'], countries: ['DE'] },
  { canonicalName: 'Zalando', domain: 'zalando.com', aliases: ['zalando'] },
  { canonicalName: 'Mercadona', domain: 'mercadona.com', aliases: ['mercadona'], countries: ['ES', 'PT'] },
  { canonicalName: 'El Corte Inglés', domain: 'elcorteingles.es', aliases: ['el corte ingles', 'el corte inglés'], countries: ['ES', 'PT'] },
  { canonicalName: 'Renfe', domain: 'renfe.com', aliases: ['renfe'], countries: ['ES'] },
  { canonicalName: 'Repsol', domain: 'repsol.com', aliases: ['repsol'], countries: ['ES', 'PT'] },
  { canonicalName: 'Esselunga', domain: 'esselunga.it', aliases: ['esselunga'], countries: ['IT'] },
  { canonicalName: 'Conad', domain: 'conad.it', aliases: ['conad'], countries: ['IT'] },
  { canonicalName: 'Trenitalia', domain: 'trenitalia.com', aliases: ['trenitalia'], countries: ['IT'] },
  { canonicalName: 'Autogrill', domain: 'autogrill.it', aliases: ['autogrill'], countries: ['IT'] },
  { canonicalName: 'Albert Heijn', domain: 'albert-heijn.nl', aliases: ['albert heijn'], countries: ['NL', 'BE'] },
  { canonicalName: 'Bol.com', domain: 'bol.com', aliases: ['bol.com'], countries: ['NL', 'BE'] },
  { canonicalName: 'HEMA', domain: 'hema.nl', aliases: ['hema'], countries: ['NL', 'BE'] },
  { canonicalName: 'Action', domain: 'action.com', aliases: ['action'], countries: ['NL'] },
  // India and Pakistan
  { canonicalName: 'HDFC Bank', domain: 'hdfcbank.com', aliases: ['hdfc bank credit card', 'hdfc bank'], countries: ['IN'] },
  { canonicalName: 'Indigo Paints', domain: 'indigopaints.com', aliases: ['indigo paints'], countries: ['IN'] },
  { canonicalName: 'Amazon Pay', domain: 'amazonpay.com', aliases: ['amazon pay india'], countries: ['IN'] },
  { canonicalName: 'Swiggy', domain: 'swiggy.com', aliases: ['swiggy', 'swiggy instamart'], countries: ['IN'] },
  { canonicalName: 'Zomato', domain: 'zomato.com', aliases: ['zomato', 'زوماتو'] },
  { canonicalName: 'Blinkit', domain: 'blinkit.com', aliases: ['blinkit'], countries: ['IN'] },
  { canonicalName: 'BigBasket', domain: 'bigbasket.com', aliases: ['bigbasket', 'big basket'], countries: ['IN'] },
  { canonicalName: 'DMart', domain: 'dmart.in', aliases: ['dmart', 'd mart'], countries: ['IN'] },
  { canonicalName: 'Flipkart', domain: 'flipkart.com', aliases: ['flipkart'], countries: ['IN'] },
  { canonicalName: 'Paytm', domain: 'paytm.com', aliases: ['paytm'], countries: ['IN'] },
  { canonicalName: 'PhonePe', domain: 'phonepe.com', aliases: ['phonepe'], countries: ['IN'] },
  { canonicalName: 'Airtel', domain: 'airtel.com', aliases: ['airtel'], countries: ['IN'] },
  { canonicalName: 'Apollo Pharmacy', domain: 'apollopharmacy.in', aliases: ['apollo pharmacy'], countries: ['IN'] },
  { canonicalName: 'BookMyShow', domain: 'bookmyshow.com', aliases: ['bookmyshow', 'book my show'], countries: ['IN'] },
  { canonicalName: 'MakeMyTrip', domain: 'makemytrip.com', aliases: ['makemytrip', 'make my trip'], countries: ['IN'] },
  { canonicalName: 'Chai Point', domain: 'chaipoint.com', aliases: ['chai point'], countries: ['IN'] },
  { canonicalName: 'Daraz', domain: 'daraz.pk', aliases: ['daraz'], countries: ['PK'] },
  { canonicalName: 'foodpanda', domain: 'foodpanda.com', aliases: ['foodpanda', 'food panda', 'foodpanda sg'] },
  { canonicalName: 'JazzCash', domain: 'jazzcash.com.pk', aliases: ['jazzcash', 'jazz cash'], countries: ['PK'] },
  { canonicalName: 'Easypaisa', domain: 'easypaisa.com.pk', aliases: ['easypaisa', 'easy paisa'], countries: ['PK'] },
  { canonicalName: 'Zong', domain: 'zong.com.pk', aliases: ['zong'], countries: ['PK'] },
  { canonicalName: 'Telenor', domain: 'telenor.com', aliases: ['telenor pakistan', 'telenor'], countries: ['PK'] },
  // Turkey and Latin America
  { canonicalName: 'A101', domain: 'a101.com.tr', aliases: ['a101'], countries: ['TR'] },
  { canonicalName: 'BİM', domain: 'bim.com.tr', aliases: ['bim'], countries: ['TR'] },
  { canonicalName: 'Trendyol', domain: 'trendyol.com', aliases: ['trendyol'] },
  { canonicalName: 'Hepsiburada', domain: 'hepsiburada.com', aliases: ['hepsiburada'], countries: ['TR'] },
  { canonicalName: 'Getir', domain: 'getir.com', aliases: ['getir'], countries: ['TR'] },
  { canonicalName: 'Turkcell', domain: 'turkcell.com.tr', aliases: ['turkcell'], countries: ['TR'] },
  { canonicalName: 'Türk Telekom', domain: 'turktelekom.com.tr', aliases: ['turk telekom', 'türk telekom'], countries: ['TR'] },
  { canonicalName: 'Turkish Airlines', domain: 'turkishairlines.com', aliases: ['turkish airlines', 'الخطوط التركية', 'الخطوط الجوية التركية'] },
  { canonicalName: 'Opet', domain: 'opet.com.tr', aliases: ['opet'], countries: ['TR'] },
  { canonicalName: 'Mercado Livre', domain: 'mercadolivre.com', aliases: ['mercadolivre', 'mercado livre'], countries: ['BR'] },
  { canonicalName: 'Pão de Açúcar', domain: 'paodeacucar.com', aliases: ['pao de acucar', 'pão de açúcar'], countries: ['BR'] },
  { canonicalName: 'Americanas', domain: 'americanas.com.br', aliases: ['americanas'], countries: ['BR'] },
  { canonicalName: 'Magalu', domain: 'magazineluiza.com.br', aliases: ['magalu', 'magazine luiza'], countries: ['BR'] },
  { canonicalName: 'Claro', domain: 'claro.com.br', aliases: ['claro'], countries: ['BR'] },
  { canonicalName: 'Éxito', domain: 'exito.com', aliases: ['exito', 'éxito'], countries: ['CO'] },
  { canonicalName: 'Soriana', domain: 'soriana.com', aliases: ['soriana'], countries: ['MX'] },
  { canonicalName: 'Telcel', domain: 'telcel.com', aliases: ['telcel'], countries: ['MX'] },
  { canonicalName: 'Rappi', domain: 'rappi.com', aliases: ['rappi', 'rappi colombia'], countries: ['CO', 'MX'] },
  { canonicalName: 'Mercado Pago', domain: 'mercadopago.com', aliases: ['mercado pago', 'mercadopago'] },
  { canonicalName: 'Tottus', domain: 'tottus.com.pe', aliases: ['tottus'], countries: ['PE'] },
  { canonicalName: 'Yape', domain: 'yape.com.pe', aliases: ['yape'], countries: ['PE'] },
  // Singapore and Australia
  { canonicalName: 'Grab', domain: 'grab.com', aliases: ['grab', 'grab rides', 'grabfood'], countries: ['SG'] },
  { canonicalName: 'Singtel', domain: 'singtel.com', aliases: ['singtel'], countries: ['SG'] },
  { canonicalName: 'Woolworths', domain: 'woolworths.com.au', aliases: ['woolworths'], countries: ['AU'] },
  { canonicalName: 'Coles', domain: 'coles.com.au', aliases: ['coles'], countries: ['AU'] },
  { canonicalName: 'Bunnings', domain: 'bunnings.com.au', aliases: ['bunnings', 'bunnings warehouse'], countries: ['AU'] },
  { canonicalName: 'JB Hi-Fi', domain: 'jbhifi.com.au', aliases: ['jb hi-fi', 'jb hifi'], countries: ['AU'] },
  { canonicalName: 'Telstra', domain: 'telstra.com.au', aliases: ['telstra'], countries: ['AU'] },
  { canonicalName: 'Optus', domain: 'optus.com.au', aliases: ['optus'], countries: ['AU'] },
  { canonicalName: 'Ampol', domain: 'ampol.com.au', aliases: ['ampol'], countries: ['AU'] },
  { canonicalName: 'Chemist Warehouse', domain: 'chemistwarehouse.com.au', aliases: ['chemist warehouse'], countries: ['AU'] },
];

// Exact single words that are also common given or family names ("Tamara",
// "Al Ansari") or another business in the other market ("Danube" Home) are left
// to Brand Search, where only a claimed brand is accepted.
// Merchants whose Brandfetch name match is a different company (checked by eye),
// with no correct logo on any domain Brandfetch has and no official app icon
// fit to pin. They keep their letter.
const NO_RELIABLE_LOGO: readonly string[] = [
  'presto', // presto.com is unrelated to the Canadian PRESTO transit card.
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

// Rows may have several branch suffixes. Index each exact alias once so the
// cost of trying the prefixes does not grow with the worldwide catalogue.
const MERCHANT_BY_ALIAS = new Map<string, ReviewedMerchant>();
for (const merchant of MERCHANTS) {
  for (const alias of merchant.aliases) MERCHANT_BY_ALIAS.set(alias, merchant);
}

/** Whether a cleaned name is a reviewed alias in any country: cleanup stops there. */
export function isReviewedAlias(candidate: string): boolean {
  const key = identityKey(candidate);
  return MERCHANT_BY_ALIAS.has(key);
}

/** The reviewed brand whose alias this name starts with, for brands whose messages add a branch. */
export function verifiedBranchIdentity(prefix: string, country: string | null): VerifiedMerchantIdentity | null {
  const key = identityKey(prefix);
  // The branch-suffix filter recognizes English business types only. Never
  // infer a merchant from a partial Arabic name such as نون للخياطة.
  if (/\p{Script=Arabic}/u.test(key)) return null;
  const branches = MERCHANT_BY_ALIAS.get(key)?.branches;
  return branches === true || (branches && country && branches.includes(country))
    ? verifiedMerchantIdentity(key, country) : null;
}

/**
 * The reviewed brand for a cleaned name. An entry limited to some countries
 * ("Vivo" is Brazil's phone company, but a phone maker elsewhere) applies only
 * for a user in one of them; omit `country` only in tests of the table itself.
 */
export function verifiedMerchantIdentity(candidate: string, country?: string | null): VerifiedMerchantIdentity | null {
  const key = identityKey(candidate);
  const identity = MERCHANT_BY_ALIAS.get(key);
  if (!identity || (identity.countries && country !== undefined && (!country || !identity.countries.includes(country)))) return null;
  const { canonicalName, domain, logoUrl, icon } = identity;
  return logoUrl ? { canonicalName, domain, logoUrl } : icon ? { canonicalName, domain, icon } : { canonicalName, domain };
}

/** Every reviewed identity with its aliases, for the identity-table tests. */
export function verifiedMerchantIdentities(): readonly ReviewedMerchant[] {
  return MERCHANTS;
}

function brandfetchClientId(): string {
  return process.env.EXPO_PUBLIC_WAFRA_BRANDFETCH_CLIENT_ID?.trim() || '1idPBg9EKr252UlBUPZ';
}

const BRANDFETCH_CDN_HOST = 'cdn.brandfetch.io';
// The only hosts logo artwork is drawn from: Brandfetch's Logo API CDN,
// Apple's App Store artwork CDN for the fixed icons above, and Google's
// site-icon service for a brand site's own icon (siteIconUrl).
const SITE_ICON_HOST = 't3.gstatic.com';
const LOGO_IMAGE_HOSTS: readonly string[] = [BRANDFETCH_CDN_HOST, 'is1-ssl.mzstatic.com', SITE_ICON_HOST];

/** The largest logo tile outside Recap's artwork, and its pixels at 3x. */
const MAX_TILE_POINTS = 64;
const TILE_LOGO_PIXELS = 192;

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
 *
 * `size` is the tile in points. Brandfetch otherwise sends whatever the brand
 * uploaded (Emirates NBD: 2048px, 136 KB, for a 36pt tile), so a tile asks for
 * one size that is sharp on a 3x screen. Asked for here rather than in the
 * resolver, so logos already remembered on the phone get it too. Without a
 * size, or for the larger Recap artwork, the original is used.
 */
export function logoImageSource(uri: string, size = 0): { uri: string; headers?: Readonly<Record<string, string>> } {
  if (!uri.startsWith(`https://${BRANDFETCH_CDN_HOST}/`)) return { uri };
  const headers = brandfetchRequestHeaders();
  const sized = size > 0 && size <= MAX_TILE_POINTS
    ? uri.replace(/^(https:\/\/[^/]+\/domain\/[^/]+)\/fallback\/404\?/, `$1/w/${TILE_LOGO_PIXELS}/h/${TILE_LOGO_PIXELS}/fallback/404?`) : uri;
  return headers.Referer ? { uri: sized, headers } : { uri: sized };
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

/**
 * A website's own icon (its apple-touch-icon or favicon), from Google's
 * site-icon service: the icon a browser shows for the site. Only a validated
 * domain is sent, never a merchant name. The service is undocumented and has
 * no published terms or limits; when it has no icon it answers 404 and the
 * tile falls back. It may answer with a small favicon, so the tile refuses one
 * under MIN_SITE_ICON_PIXELS rather than draw it blurred.
 */
export function siteIconUrl(domain: string): string | null {
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,62})\.)+[a-z]{2,24}$/i.test(domain)) return null;
  return `https://${SITE_ICON_HOST}/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://${domain.toLowerCase()}`)}&size=128`;
}

/** The smallest site icon worth drawing in a 34-48pt tile. */
export const MIN_SITE_ICON_PIXELS = 48;

export function isSiteIconUrl(uri: string): boolean {
  return uri.startsWith(`https://${SITE_ICON_HOST}/`);
}

/** A reviewed identity's artwork: its fixed official image, its site icon, else Brandfetch's logo for its domain. */
export function identityLogoUrl(identity: { readonly domain: string; readonly logoUrl?: string; readonly icon?: 'site' }): string | null {
  if (identity.logoUrl !== undefined) return officialLogoUrl(identity.logoUrl);
  return identity.icon === 'site' ? siteIconUrl(identity.domain) : verifiedLogoUrl(identity.domain);
}

/**
 * What to draw when the first artwork cannot load: a Brandfetch logo falls back
 * to the site's own icon (Brandfetch has nothing for dm.de or lieferando.de),
 * and a site icon to Brandfetch's. A fixed App Store icon has none.
 */
export function fallbackLogoUrl(identity: { readonly domain: string; readonly logoUrl?: string; readonly icon?: 'site' }): string | null {
  if (identity.logoUrl !== undefined) return null;
  return identity.icon === 'site' ? verifiedLogoUrl(identity.domain) : siteIconUrl(identity.domain);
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

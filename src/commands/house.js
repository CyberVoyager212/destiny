const { MessageEmbed } = require("discord.js");
const { errorReply } = require("../utils/helpers/errorReply");
const { getUserLang, getLang } = require("../utils/helpers/languageHelper");
const emojis = require("../emoji.json");


function chooseEmoji(amount) {
  if (amount > 100000) return emojis.money.high;
  if (amount > 10000) return emojis.money.medium;
  return emojis.money.low;
}

exports.execute = async (client, message, args) => {
  let action = args[0];
  let userId = message.author.id;
  const t = async (key, placeholders = {}) => await getLang(userId, 'house', key, placeholders);
  const displayName = message.member ? message.member.displayName : message.author.username;
  let housesKey = `houses_${userId}`;

  async function getBalance(id) {
    const raw = await client.eco.fetchMoney(id);
    if (raw === null || raw === undefined) return 0;
    if (typeof raw === "object" && raw !== null && "amount" in raw) return Number(raw.amount) || 0;
    return Number(raw) || 0;
  }

  let userMoney = await getBalance(userId);

  let oxyId = client.config?.ownerId;
  let oxyMoney = 0;
  if (oxyId) oxyMoney = await getBalance(oxyId);

  let houses = (await client.db.get(housesKey)) || [];

  const actionAliases = {
    al: 'buy',
    liste: 'tablo',
    list: 'tablo',
    table: 'tablo',
    rent: 'kiraya',
    forrent: 'kiraya',
    rentaccept: 'kiracikabul',
    acceptoffer: 'kiracikabul',
    acceptrent: 'kiracikabul',
    rentreject: 'kirayareddet',
    rejectrent: 'kirayareddet',
    newrentoffer: 'kirayareddet',
    collect: 'kiratopla',
    collectrent: 'kiratopla',
    sell: 'sat',
    forsale: 'sat',
    sellaccept: 'satkabul',
    acceptsale: 'satkabul',
    sellreject: 'satreddet',
    newsaleoffer: 'satreddet',
    rejectsale: 'satreddet',
  };
  if (action && actionAliases[action]) action = actionAliases[action];

  if (!action) {
    return await message.channel.send(await t('usage', { user: displayName }));
  }

  if (action === "tablo") {
    return sendHouseTable(message, houses, t);
  }

  if (action === "buy") {
    let size = parseFloat(args[1]);
    let city = args[2];
    let age = parseInt(args[3]);

    if (!size || !city || isNaN(age)) {
      return await message.channel.send(await t('buy_params_error', { user: displayName }));
    }

    let basePrice = size * 2000;
    let multiplier = getCityMultiplier(city);
    let price = Math.max(5000, basePrice * multiplier - age * 1000);

    if (houses.length > 0) {
      price = Math.floor(price * 1.25);
    }
    price = Math.round(price);

    userMoney = await getBalance(userId);
    if (userMoney < price) {
      return await message.channel.send(await t('insufficient_balance', {
        user: displayName,
        balance: userMoney.toLocaleString(),
        balanceEmoji: chooseEmoji(userMoney),
        price: price.toLocaleString(),
      }));
    }

    const removeResult = await client.eco.removeMoney(userId, Number(price));
    if (oxyId && oxyId !== userId) await client.eco.addMoney(oxyId, Number(price));

    let newHouse = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      size,
      city,
      age,
      purchasePrice: price,
      rented: false,
      rentStart: null,
      lastRentCollection: null,
      agreedRent: null,
      rentOffer: null,
      saleOffer: null,
    };
    houses.push(newHouse);
    await client.db.set(housesKey, houses);

    const newUserMoney =
      removeResult && typeof removeResult === "object" && typeof removeResult.after === "number"
        ? removeResult.after
        : await getBalance(userId);
    return await message.channel.send(await t('buy_success', {
      price: price.toLocaleString(),
      priceEmoji: chooseEmoji(price),
      balance: newUserMoney.toLocaleString(),
      balanceEmoji: chooseEmoji(newUserMoney),
      houseId: newHouse.id,
    }));
  }

  let houseId;
  const rawId = args[1];

  if (
    [
      "kiraya",
      "kiracikabul",
      "kirayareddet",
      "kiratopla",
      "sat",
      "satkabul",
      "satreddet",
    ].includes(action)
  ) {
    if (!rawId) {
      return await message.channel.send(await t('missing_house_id', { user: displayName }));
    }
    houseId = parseInt(rawId, 10);
    if (isNaN(houseId)) {
      return await message.channel.send(await t('invalid_house_id'));
    }
  }

  const houseIndex = houses.findIndex((h) => h.id === houseId);
  if (houseIndex === -1) {
    return await message.channel.send(await t('house_not_found'));
  }
  const house = houses[houseIndex];

  if (action === "kiraya") {
    if (house.rented) {
      return await message.channel.send(await t('already_rented'));
    }
    let offer = generateRentOffer(house);
    house.rentOffer = offer;
    houses[houseIndex] = house;
    await client.db.set(housesKey, houses);
    return await message.channel.send(await t('rent_offer', {
      offer: offer.toLocaleString(),
      emoji: chooseEmoji(offer),
      houseId: house.id,
    }));
  }

  if (action === "kiracikabul") {
    if (!house.rentOffer) {
      return await message.channel.send(await t('no_rent_offer'));
    }
    house.rented = true;
    house.agreedRent = house.rentOffer;
    house.rentStart = Date.now();
    house.lastRentCollection = Date.now();
    house.rentOffer = null;
    houses[houseIndex] = house;
    await client.db.set(housesKey, houses);
    return await message.channel.send(await t('rent_accepted', {
      rent: house.agreedRent.toLocaleString(),
      emoji: chooseEmoji(house.agreedRent),
    }));
  }

  if (action === "kirayareddet") {
    if (!house.rentOffer) {
      return await message.channel.send(await t('no_offer_to_reject'));
    }
    let newOffer = generateRentOffer(house);
    house.rentOffer = newOffer;
    houses[houseIndex] = house;
    await client.db.set(housesKey, houses);
    return await message.channel.send(await t('new_rent_offer', {
      offer: newOffer.toLocaleString(),
      emoji: chooseEmoji(newOffer),
      houseId: house.id,
    }));
  }

  if (action === "kiratopla") {
    if (!house.rented || !house.agreedRent) {
      return await message.channel.send(await t('not_rented_yet'));
    }
    let now = Date.now();
    let last = house.lastRentCollection || house.rentStart;
    let daysPassed = Math.floor((now - last) / (1000 * 60 * 60 * 24));
    if (daysPassed < 1) {
      return await message.channel.send(await t('rent_too_soon', { user: displayName }));
    }
    let income = daysPassed * house.agreedRent;
    house.lastRentCollection = now;
    houses[houseIndex] = house;
    await client.db.set(housesKey, houses);

    await client.eco.addMoney(userId, income);

    return await message.channel.send(await t('rent_collected', {
      income: income.toLocaleString(),
      emoji: chooseEmoji(income),
      days: daysPassed,
    }));
  }

  if (action === "sat") {
    let offer = generateSaleOffer(house);
    house.saleOffer = offer;
    houses[houseIndex] = house;
    await client.db.set(housesKey, houses);
    return await message.channel.send(await t('sale_offer', {
      offer: offer.toLocaleString(),
      emoji: chooseEmoji(offer),
      houseId: house.id,
    }));
  }

  if (action === "satkabul") {
    if (!house.saleOffer) {
      return await message.channel.send(await t('no_sale_offer'));
    }
    let salePrice = house.saleOffer;

    await client.eco.addMoney(userId, salePrice);

    houses.splice(houseIndex, 1);
    await client.db.set(housesKey, houses);
    return await message.channel.send(await t('sale_accepted', {
      price: salePrice.toLocaleString(),
      emoji: chooseEmoji(salePrice),
    }));
  }

  if (action === "satreddet") {
    if (!house.saleOffer) {
      return await message.channel.send(await t('no_sale_to_reject'));
    }
    let newOffer = generateSaleOffer(house);
    house.saleOffer = newOffer;
    houses[houseIndex] = house;
    await client.db.set(housesKey, houses);
    return await message.channel.send(await t('new_sale_offer', {
      offer: newOffer.toLocaleString(),
      emoji: chooseEmoji(newOffer),
      houseId: house.id,
    }));
  }

  return await message.channel.send(await t('invalid_action'));
};

function getCityMultiplier(city) {
  const cities = {
    Adana: 1.3,
    Adıyaman: 1.1,
    Afyonkarahisar: 1.1,
    Ağrı: 1.0,
    Aksaray: 1.1,
    Amasya: 1.0,
    Ankara: 1.8,
    Antalya: 1.6,
    Ardahan: 1.0,
    Artvin: 1.0,
    Aydın: 1.3,
    Balıkesir: 1.2,
    Bartın: 1.0,
    Batman: 1.1,
    Bayburt: 1.0,
    Bilecik: 1.1,
    Bingöl: 1.0,
    Bitlis: 1.0,
    Bolu: 1.1,
    Burdur: 1.0,
    Bursa: 1.5,
    Çanakkale: 1.2,
    Çankırı: 1.0,
    Çorum: 1.1,
    Denizli: 1.2,
    Diyarbakır: 1.1,
    Düzce: 1.1,
    Edirne: 1.1,
    Elazığ: 1.1,
    Erzincan: 1.0,
    Erzurum: 1.0,
    Eskişehir: 1.1,
    Gaziantep: 1.3,
    Giresun: 1.0,
    Gümüşhane: 1.0,
    Hakkari: 1.0,
    Hatay: 1.2,
    Iğdır: 1.0,
    Isparta: 1.1,
    İstanbul: 2.0,
    İzmir: 1.7,
    Kahramanmaraş: 1.2,
    Karabük: 1.0,
    Karaman: 1.0,
    Kars: 1.0,
    Kastamonu: 1.0,
    Kayseri: 1.2,
    Kırıkkale: 1.0,
    Kırklareli: 1.1,
    Kırşehir: 1.0,
    Kilis: 1.0,
    Kocaeli: 1.4,
    Konya: 1.2,
    Kütahya: 1.1,
    Malatya: 1.1,
    Manisa: 1.2,
    Mardin: 1.1,
    Mersin: 1.1,
    Muğla: 1.6,
    Muş: 1.0,
    Nevşehir: 1.2,
    Niğde: 1.1,
    Ordu: 1.1,
    Osmaniye: 1.1,
    Rize: 1.1,
    Sakarya: 1.3,
    Samsun: 1.2,
    Siirt: 1.0,
    Sinop: 1.0,
    Sivas: 1.0,
    Şanlıurfa: 1.1,
    Şırnak: 1.0,
    Tekirdağ: 1.3,
    Tokat: 1.1,
    Trabzon: 1.1,
    Tunceli: 1.0,
    Uşak: 1.0,
    Van: 1.1,
    Yalova: 1.2,
    Yozgat: 1.0,
    Zonguldak: 1.1,
  };
  const foundKey = Object.keys(cities).find(
    (k) => k.toLowerCase() === String(city).toLowerCase()
  );
  return foundKey ? cities[foundKey] : 1.0;
}

function generateRentOffer(house) {
  let baseRent = house.size * 10;
  let ageFactor = Math.max(0.5, 1 - house.age * 0.01);
  let offer = baseRent * ageFactor;
  offer *= 1 + (Math.random() - 0.5) * 0.1;
  return Math.round(offer);
}

function generateSaleOffer(house) {
  let variation = 1 + (Math.random() - 0.5) * 0.2;
  return Math.round(house.purchasePrice * variation);
}

async function sendHouseTable(message, houses, t) {
  let embed = new MessageEmbed()
    .setTitle(await t('table_title'))
    .setColor("GREEN");
  if (!houses || houses.length === 0) {
    embed.setDescription(await t('table_empty'));
  } else {
    for (const house of houses.slice(0, 25)) {
      const status = await t(house.rented ? 'table_status_rented' : 'table_status_vacant');
      const rentLine =
        house.rented && house.agreedRent
          ? await t('table_rent', { amount: house.agreedRent.toLocaleString(), emoji: chooseEmoji(house.agreedRent) })
          : "";
      embed.addField(
        await t('table_field_title', { id: house.id }),
        await t('table_field_body', {
          city: house.city,
          size: house.size,
          age: house.age,
          purchase: house.purchasePrice.toLocaleString(),
          purchaseEmoji: chooseEmoji(house.purchasePrice),
          status,
          rentLine,
        }),
        false
      );
    }
  }
  return message.channel.send({ embeds: [embed] });
}

exports.help = {
  name: 'house',
  usage: 'house <buy|list|rent|rentaccept|rentreject|collect|sell|sellaccept|sellreject> [params]',
  description: 'Buy, rent out, collect rent, or sell houses.',
  category: 'Economy',
  cooldown: 5,
};

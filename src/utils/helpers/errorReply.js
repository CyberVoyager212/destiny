/**
 * Hata mesajı gönderir ve isteğe bağlı olarak otomatik siler
 * @param {Message} message - Discord mesaj objesi
 * @param {string} text - Hata mesajı metni
 * @param {number} deleteAfter - Kaç ms sonra silinecek (0 = silinmez, varsayılan: 8000)
 * @returns {Promise<Message>} Gönderilen hata mesajı
 */
async function errorReply(message, text, deleteAfter = 8000) {
  try {
    const errMsg = await message.reply(text);
    
    if (deleteAfter > 0) {
      setTimeout(() => {
        message.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, deleteAfter);
    }
    
    return errMsg;
  } catch (error) {
    console.error('errorReply helper error:', error);
    return null;
  }
}

/**
 * Kanal'a hata mesajı gönderir ve isteğe bağlı olarak otomatik siler
 * @param {TextChannel} channel - Discord kanal objesi
 * @param {string} text - Hata mesajı metni
 * @param {number} deleteAfter - Kaç ms sonra silinecek (0 = silinmez, varsayılan: 8000)
 * @param {Message} originalMessage - Kullanıcının orijinal mesajı (silinmesi için)
 * @returns {Promise<Message>} Gönderilen hata mesajı
 */
async function errorSend(channel, text, deleteAfter = 8000, originalMessage = null) {
  try {
    const errMsg = await channel.send(text);
    
    if (deleteAfter > 0) {
      setTimeout(() => {
        if (originalMessage) originalMessage.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, deleteAfter);
    }
    
    return errMsg;
  } catch (error) {
    console.error('errorSend helper error:', error);
    return null;
  }
}

/**
 * Embed ile hata mesajı gönderir ve isteğe bağlı olarak otomatik siler
 * @param {Message} message - Discord mesaj objesi
 * @param {MessageEmbed} embed - Hata embed'i
 * @param {number} deleteAfter - Kaç ms sonra silinecek (0 = silinmez, varsayılan: 8000)
 * @returns {Promise<Message>} Gönderilen hata mesajı
 */
async function errorReplyEmbed(message, embed, deleteAfter = 8000) {
  try {
    const errMsg = await message.reply({ embeds: [embed] });
    
    if (deleteAfter > 0) {
      setTimeout(() => {
        message.delete().catch(() => {});
        errMsg.delete().catch(() => {});
      }, deleteAfter);
    }
    
    return errMsg;
  } catch (error) {
    console.error('errorReplyEmbed helper error:', error);
    return null;
  }
}

module.exports = {
  errorReply,
  errorSend,
  errorReplyEmbed,
};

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

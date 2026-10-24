const crypto = require("crypto");
const { GridFSBucket, ObjectId } = require("mongodb");
const mongoose = require("mongoose");
const Ticket = require("../models/raisetickect");

const MAX_ATTACHMENT_SIZE = 5 * 1024 * 1024;
const ALLOWED_ATTACHMENTS = new Map([
  [".jpg", { contentType: "image/jpeg", signatures: ["jpeg"] }],
  [".jpeg", { contentType: "image/jpeg", signatures: ["jpeg"] }],
  [".png", { contentType: "image/png", signatures: ["png"] }],
  [".pdf", { contentType: "application/pdf", signatures: ["pdf"] }],
]);
const BUCKET_NAME = "attachments";

const getExtension = (filename) =>
  filename.slice(filename.lastIndexOf(".")).toLowerCase();

const hasSignature = (buffer, signature) => {
  if (signature === "jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (signature === "png") {
    return buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
  }
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
};

const validateAttachment = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    return { valid: false, message: "Invalid attachment" };
  }

  const extension = getExtension(file.originalname || "");
  const definition = ALLOWED_ATTACHMENTS.get(extension);
  if (!definition || file.size > MAX_ATTACHMENT_SIZE) {
    return { valid: false, message: "Attachments must be JPG, JPEG, PNG, or PDF files up to 5 MB" };
  }

  if (
    file.mimetype !== definition.contentType ||
    !definition.signatures.some((signature) => hasSignature(file.buffer, signature))
  ) {
    return { valid: false, message: "The attachment content does not match its file type" };
  }

  return {
    valid: true,
    extension,
    contentType: definition.contentType,
  };
};

const getBucket = () => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    throw new Error("MongoDB is not connected");
  }
  return new GridFSBucket(mongoose.connection.db, { bucketName: BUCKET_NAME });
};

const uploadAttachment = (file, ticketId, options = {}) =>
  new Promise((resolve, reject) => {
    const uploadBucket = options.bucket || getBucket();
    const filename = `${crypto.randomUUID()}${getExtension(file.originalname).toLowerCase()}`;
    const originalName = file.originalname
      .replace(/[^\w.\- ]/g, "_")
      .slice(0, 120);
    const uploadStream = uploadBucket.openUploadStream(filename, {
      contentType: file.mimetype,
      metadata: {
        application: "campus-helpdesk",
        ticketId: String(ticketId),
        originalName,
      },
    });

    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      if (uploadStream.id) error.fileId = uploadStream.id;
      reject(error);
    };
    uploadStream.once("error", fail);
    uploadStream.once("finish", () => {
      if (settled) return;
      settled = true;
      resolve({
        fileId: uploadStream.id,
        filename: originalName,
        contentType: file.mimetype,
        size: file.size,
      });
    });
    try {
      uploadStream.end(file.buffer);
    } catch (error) {
      fail(error);
    }
  });

const deleteAttachment = async (fileId) => {
  if (!fileId) return;
  const id = fileId instanceof ObjectId ? fileId : new ObjectId(fileId);
  await getBucket().delete(id);
};

const rollbackAttachmentForTicket = async ({
  fileId,
  ticketId,
  TicketModel = Ticket,
  deleteFile = deleteAttachment,
}) => {
  if (!fileId || !ticketId) return { deleted: false, reason: "missing-identifiers" };

  const references = await TicketModel.countDocuments({
    "attachment.fileId": fileId,
    _id: { $ne: ticketId },
  });
  if (references > 0) {
    return { deleted: false, reason: "referenced-by-another-ticket" };
  }

  await deleteFile(fileId);
  return { deleted: true, reason: "current-request-file-removed" };
};

const downloadAttachment = (fileId) => {
  if (!ObjectId.isValid(fileId)) {
    return null;
  }
  return getBucket().openDownloadStream(new ObjectId(fileId));
};

module.exports = {
  ALLOWED_ATTACHMENTS,
  MAX_ATTACHMENT_SIZE,
  deleteAttachment,
  downloadAttachment,
  rollbackAttachmentForTicket,
  uploadAttachment,
  validateAttachment,
};

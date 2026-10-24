const mongoose = require("mongoose");
const {
  departments,
  ticketStatuses,
  ticketPriorities,
} = require("../utils/validation");

const raiseTicketSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 120,
    },
    category: { type: String, required: true, enum: departments, trim: true },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 5000,
    },
    status: {
      type: String,
      enum: ticketStatuses,
      default: "Open",
    },
    priority: {
      type: String,
      enum: ticketPriorities,
      default: "Medium",
      trim: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    submissionId: {
      type: String,
      trim: true,
      match: /^[0-9a-f-]{36}$/i,
    },
    creationState: {
      type: String,
      enum: ["pending", "completed"],
      default: "completed",
    },
    admin: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    resolutionConfirmedAt: {
      type: Date,
      default: null,
    },
    reopenCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastReopenedAt: {
      type: Date,
      default: null,
    },
    feedbackRating: {
      type: Number,
      min: 1,
      max: 5,
    },
    feedbackComment: {
      type: String,
      trim: true,
      maxlength: 2000,
    },
    feedbackSubmittedAt: {
      type: Date,
      default: null,
    },
    attachment: {
      _id: false,
      fileId: { type: mongoose.Schema.Types.ObjectId },
      filename: { type: String, maxlength: 120 },
      contentType: { type: String, enum: ["image/jpeg", "image/png", "application/pdf"] },
      size: { type: Number, max: 5 * 1024 * 1024 },
    },
  },
  { timestamps: true },
);

raiseTicketSchema.index({ category: 1, createdAt: -1 });
raiseTicketSchema.index({ category: 1, status: 1, priority: 1, createdAt: -1 });
raiseTicketSchema.index(
  { student: 1, submissionId: 1 },
  { unique: true, partialFilterExpression: { submissionId: { $type: "string" } } },
);

module.exports = mongoose.model("RaiseTicket", raiseTicketSchema);

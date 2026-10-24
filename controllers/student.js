const crypto = require("crypto");
const Ticket = require("../models/raisetickect");
const { actions, recordTicketHistory } = require("../utils/ticket-history");
const { validationResult } = require("express-validator");
const {
  rollbackAttachmentForTicket,
  uploadAttachment,
  validateAttachment,
} = require("../utils/attachments");
const {
  notificationTypes,
  notifyAdmins,
  safelyNotify,
} = require("../utils/notifications");
const { getNotificationSummary } = require("../utils/notification-summary");
const { releasePendingSubmissionId } = require("../utils/ticket-submission");

const logRollbackFailure = (ticketId, fileId, error) => {
  console.error(
    "Attachment rollback failed:",
    error.name || "Error",
    error.message,
    `ticket=${ticketId}`,
    `file=${fileId || "none"}`,
  );
};

exports.getStudentDashboard = async (req, res, next) => {
  try {
    const studentId = req.session.user._id;

    // Get all tickets of logged-in student
    const tickets = await Ticket.find({
      student: studentId,
      creationState: { $ne: "pending" },
    }).sort({ createdAt: -1 });

    // Counts
    const totalTickets = tickets.length;

    const openTickets = tickets.filter(
      (ticket) => ticket.status === "Open",
    ).length;

    const resolvedTickets = tickets.filter(
      (ticket) => ticket.status === "Resolved",
    ).length;
    const notificationSummary = await getNotificationSummary(
      req.authenticatedUser._id,
    );

    res.render("student/student", {
      title: "Student Dashboard",
      isLoggedIn: req.isLoggedIn,
      user: req.session.user,

      tickets: tickets,
      totalTickets: totalTickets,
      openTickets: openTickets,
      resolvedTickets: resolvedTickets,
      notificationSummary,
    });
  } catch (err) {
    next(err);
  }
};

exports.getRaiseTicket = async (req, res, next) => {
  try {
    const notificationSummary = await getNotificationSummary(
      req.authenticatedUser._id,
    );
    res.render("student/raiseticket", {
      title: "Raise Ticket",
      isLoggedIn: req.isLoggedIn,
      user: req.session.user,
      errors: [],
      notificationSummary,
      submissionId: crypto.randomUUID(),
    });
  } catch (error) {
    next(error);
  }
};
exports.postRaiseTicket = async (req, res, next) => {
  try {
    const { title, category, description, priority } = req.body || {};
    const submissionId =
      typeof req.body?.submissionId === "string" &&
      /^[0-9a-f-]{36}$/i.test(req.body.submissionId)
        ? req.body.submissionId
        : crypto.randomUUID();
    const errors = validationResult(req);

    const attachmentResult = req.attachmentUploadError
      ? { valid: false, message: "Attachment upload failed or exceeded the 5 MB limit" }
      : req.file
        ? validateAttachment(req.file)
        : { valid: true };

    if (!errors.isEmpty() || !attachmentResult.valid) {
      const requestErrors = errors.array();
      if (!attachmentResult.valid) requestErrors.push({ msg: attachmentResult.message });
      return res.status(422).render("student/raiseticket", {
        title: "Raise Ticket",
        isLoggedIn: req.isLoggedIn,
        user: req.session.user,
        errors: requestErrors,
        submissionId,
      });
    }

    const ticket = new Ticket({
      title: title,
      category: category,
      description: description,
      status: "Open",
      priority: priority,
      student: req.session.user._id,
      submissionId,
      creationState: "pending",
    });

    await ticket.validate();
    try {
      await ticket.save();
    } catch (error) {
      if (error.code === 11000 && submissionId) {
        const existingTicket = await Ticket.findOne({
          student: req.session.user._id,
          submissionId,
        }).select("_id creationState");
        if (existingTicket?.creationState === "completed") {
          return res.redirect("/student");
        }
        if (existingTicket) {
          return res.status(409).send("Ticket submission is still in progress");
        }
      }
      throw error;
    }

    let attachmentFileId;
    try {
      if (req.file) {
        const attachment = await uploadAttachment(req.file, ticket._id);
        attachmentFileId = attachment.fileId;
        ticket.attachment = attachment;
        await ticket.save();
      }

      const history = await recordTicketHistory({
        ticket: ticket._id,
        actor: req.authenticatedUser._id,
        actorRole: "student",
        action: actions.CREATED,
      });
      ticket.creationState = "completed";
      await ticket.save();
      await safelyNotify(
        notifyAdmins({
          department: ticket.category,
          ticket: ticket._id,
          type: notificationTypes.TICKET_CREATED,
          message: `New ticket submitted: ${ticket.title}`,
          eventKey: `ticket-created:${history._id}`,
        }),
      );
    } catch (historyError) {
      attachmentFileId = attachmentFileId || historyError.fileId;
      if (attachmentFileId) {
        try {
          await rollbackAttachmentForTicket({
            fileId: attachmentFileId,
            ticketId: ticket._id,
          });
        } catch (rollbackError) {
          logRollbackFailure(ticket._id, attachmentFileId, rollbackError);
        }
      }
      try {
        await Ticket.deleteOne({ _id: ticket._id });
      } catch (rollbackError) {
        logRollbackFailure(ticket._id, attachmentFileId, rollbackError);
        // Free the retry key if deletion failed. The pending row stays hidden
        // from normal ticket views and can be inspected during recovery.
        try {
          await releasePendingSubmissionId({ ticketId: ticket._id });
        } catch (recoveryError) {
          logRollbackFailure(ticket._id, attachmentFileId, recoveryError);
        }
      }
      throw historyError;
    }

    res.redirect("/student");
  } catch (err) {
    next(err);
  }
};

exports.postLogout = (req, res, next) => {
  req.session.destroy((err) => {
    if (err) {
      return next(err);
    }
    res.redirect("/");
  });
};

const Ticket = require("../models/raisetickect");

const releasePendingSubmissionId = ({ ticketId, TicketModel = Ticket }) =>
  TicketModel.updateOne(
    { _id: ticketId, creationState: "pending" },
    { $unset: { submissionId: 1 } },
  );

module.exports = { releasePendingSubmissionId };

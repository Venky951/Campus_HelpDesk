const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const mongoose = require("mongoose");
const Ticket = require("../models/raisetickect");
const {
  buildAdminFilter,
} = require("../utils/admin-ticket-query");
const { releasePendingSubmissionId } = require("../utils/ticket-submission");
const {
  notificationTypes,
  notifyUser,
} = require("../utils/notifications");

const adminTemplate = fs.readFileSync(
  require("node:path").join(__dirname, "..", "views", "admin", "admin.ejs"),
  "utf8",
);
const adminScript = fs.readFileSync(
  require("node:path").join(
    __dirname,
    "..",
    "public",
    "js",
    "admin-dashboard.js",
  ),
  "utf8",
);

test("assignment field is optional and defaults to null", () => {
  const path = Ticket.schema.path("assignedTo");
  assert.equal(path.options.ref, "User");
  assert.equal(path.options.default, null);
});

test("ticket submissions use student-scoped retry identity and completion state", () => {
  assert.equal(Ticket.schema.path("submissionId").options.trim, true);
  assert.deepEqual(Ticket.schema.path("creationState").enumValues, [
    "pending",
    "completed",
  ]);
  assert.ok(
    Ticket.schema.indexes().some(
      ([fields, options]) =>
        fields.student === 1 &&
        fields.submissionId === 1 &&
        options.unique === true &&
        options.partialFilterExpression.submissionId.$type === "string",
    ),
  );
});

test("admin assignment filters support assigned-to-me and unassigned legacy tickets", async () => {
  const assigned = await buildAdminFilter({
    department: "IT",
    status: "All",
    priority: "All",
    assignment: "assigned",
    adminId: new mongoose.Types.ObjectId("507f1f77bcf86cd799439011"),
    search: "",
  });
  assert.deepEqual(assigned.$and, [
    { assignedTo: new mongoose.Types.ObjectId("507f1f77bcf86cd799439011") },
  ]);
  assert.deepEqual(assigned.creationState, { $ne: "pending" });

  const unassigned = await buildAdminFilter({
    department: "IT",
    status: "All",
    priority: "All",
    assignment: "unassigned",
    adminId: "507f1f77bcf86cd799439011",
    search: "",
  });
  assert.deepEqual(unassigned.$and, [
    { $or: [{ assignedTo: null }, { assignedTo: { $exists: false } }] },
  ]);
  assert.deepEqual(unassigned.creationState, { $ne: "pending" });
});

test("failed ticket cleanup releases only the pending row retry identifier", async () => {
  let update;
  await releasePendingSubmissionId({
    ticketId: "pending-ticket",
    TicketModel: {
      updateOne: async (filter, operation) => {
        update = { filter, operation };
      },
    },
  });

  assert.deepEqual(update, {
    filter: { _id: "pending-ticket", creationState: "pending" },
    operation: { $unset: { submissionId: 1 } },
  });
});

test("assignment notifications are recipient-scoped and deduplicated by event key", async () => {
  const operations = [];
  await notifyUser({
    recipient: "admin-2",
    ticket: "ticket-1",
    type: notificationTypes.ASSIGNMENT_UPDATED,
    message: "Ticket assigned to you",
    eventKey: "assignment:history-1",
    NotificationModel: {
      bulkWrite: async (batch) => operations.push(...batch),
    },
  });

  test("admin dashboard loads the assignment-aware script and submits assignment changes", () => {
    assert.match(adminTemplate, /admin-dashboard\.js\?v=assignment-1/);
    assert.match(adminTemplate, /data-submit-assignment/);
    assert.match(adminScript, /querySelectorAll\("\[data-submit-assignment\]"\)/);
    assert.match(adminScript, /select\.form\.requestSubmit\(\)/);
  });

  const operation = operations[0].updateOne;
  assert.equal(operation.upsert, true);
  assert.deepEqual(operation.filter, {
    recipient: "admin-2",
    eventKey: "assignment:history-1:admin-2",
  });
});

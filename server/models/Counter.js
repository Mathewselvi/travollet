const mongoose = require('mongoose');

// Running numbers, such as invoice numbers per financial year ('invoice-26-27').
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 }
}, {
  versionKey: false
});

module.exports = mongoose.model('Counter', counterSchema);

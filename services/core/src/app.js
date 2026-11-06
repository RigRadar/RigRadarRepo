const express = require('express');

const app = express();

app.use(express.json());

//==============================================================
// Routes get mounted here
//==============================================================

app.use('/api', require('./routes/health'));
app.use('/api', require('./routes/products'));

module.exports = app;
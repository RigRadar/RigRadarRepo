const express = require('express');

const app = express();

app.use(express.json());

//==============================================================
// Routes get mounted here
//==============================================================

app.use('/api', require('./routes/health'));
app.use('/api', require('./routes/products'));
app.use('/api', require('./routes/statistics'));
app.use('/api', require('./routes/recommend'));

module.exports = app;
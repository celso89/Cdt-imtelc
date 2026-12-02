'use strict';
const http = require('http');
const { handle } = require('./lib/app');
const port = process.env.PORT || 3000;
http.createServer(handle).listen(port, '0.0.0.0', () => console.log('CDT IMTELC a correr na porta ' + port));

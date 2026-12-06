'use strict';
const http = require('http');
const { handle } = require('./lib/app');
const port = process.env.PORT || 3000;
require('./lib/db').init().catch(e => console.error('Inicialização da base de dados:', e.message));
http.createServer(handle).listen(port, '0.0.0.0', () => console.log('CDT IMTELC a correr na porta ' + port));

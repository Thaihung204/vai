#pragma once
#ifdef _WIN32
#include <cstdio>
#include <fcntl.h>
#include <io.h>
namespace{struct StdoutNhiPhan{StdoutNhiPhan(){_setmode(_fileno(stdout),_O_BINARY);}}nhiPhan_;}
#endif

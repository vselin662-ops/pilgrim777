#include "sln3/crypto.hpp"

#include <cstdlib>
#include <iostream>

int main(int argc, char** argv) {
  uint32_t client_id = 1;
  if (argc > 1) {
    client_id = static_cast<uint32_t>(std::strtoul(argv[1], nullptr, 10));
    if (client_id == 0) client_id = 1;
  }
  sln3::crypto::Bytes32 psk{};
  if (!sln3::crypto::random_bytes(psk)) {
    std::cerr << "ERROR: CSPRNG unavailable\n";
    return 1;
  }
  std::cout << client_id << ":" << sln3::crypto::to_hex(psk) << "\n";
  sln3::crypto::secure_zero(psk.data(), psk.size());
  return 0;
}

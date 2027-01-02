cmake_minimum_required(VERSION 3.20)
project(sln3_v3 VERSION 3.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(SLN3_BUILD_SERVER "Build sln3-server and sln3-keygen binaries" ON)
option(SLN3_BUILD_DESKTOP "Build piligrim_pc downloader/desktop launcher and sln3_client" ON)
option(SLN3_BUILD_TESTS "Build SLN-3 v3 RFC + protocol unit tests" ON)
option(SLN3_USE_LIBOQS "Enable FIPS-203 ML-KEM-1024 via liboqs if installed" ON)

add_library(sln3_proto STATIC
  src/crypto.cpp
  src/wire.cpp
  src/session.cpp
  src/client.cpp
)

target_include_directories(sln3_proto PUBLIC ${CMAKE_CURRENT_SOURCE_DIR}/include)
set_target_properties(sln3_proto PROPERTIES POSITION_INDEPENDENT_CODE ON)
if(MSVC)
  target_compile_options(sln3_proto PRIVATE /W4 /permissive-)
else()
  target_compile_options(sln3_proto PRIVATE -Wall -Wextra -Wpedantic $<$<NOT:$<CONFIG:Debug>>:-O3>)
endif()

find_package(Threads REQUIRED)
target_link_libraries(sln3_proto PUBLIC Threads::Threads)
if(WIN32)
  target_link_libraries(sln3_proto PUBLIC bcrypt)
endif()

if(SLN3_USE_LIBOQS)
  find_package(liboqs QUIET)
  if(liboqs_FOUND)
    message(STATUS "SLN-3: liboqs found -> enabling hybrid ML-KEM-1024")
    target_compile_definitions(sln3_proto PUBLIC SLN3_HAS_LIBOQS=1)
    target_link_libraries(sln3_proto PUBLIC OQS::oqs)
  endif()
endif()

if(ANDROID)
  add_library(sln3 SHARED src/sln3_jni.cpp)
  target_link_libraries(sln3 PRIVATE sln3_proto log)
endif()

if(SLN3_BUILD_SERVER AND UNIX AND NOT ANDROID)
  add_executable(sln3_server src/main_server.cpp)
  target_link_libraries(sln3_server PRIVATE sln3_proto)

  add_executable(sln3_keygen src/sln3_keygen.cpp)
  target_link_libraries(sln3_keygen PRIVATE sln3_proto)
endif()

if(SLN3_BUILD_DESKTOP AND NOT ANDROID)
  add_library(sln3_pc_lib STATIC src/pc_launcher.cpp)
  target_link_libraries(sln3_pc_lib PUBLIC sln3_proto)
  if(WIN32)
    target_link_libraries(sln3_pc_lib PUBLIC ws2_32 shell32)
  endif()
  if(MSVC)
    target_compile_options(sln3_pc_lib PRIVATE /W4 /permissive-)
  else()
    target_compile_options(sln3_pc_lib PRIVATE -Wall -Wextra -Wpedantic)
  endif()

  add_executable(piligrim_pc src/piligrim_pc.cpp)
  target_link_libraries(piligrim_pc PRIVATE sln3_pc_lib)

  add_executable(sln3_client src/main_client.cpp)
  target_link_libraries(sln3_client PRIVATE sln3_pc_lib)
endif()

if(SLN3_BUILD_TESTS AND NOT ANDROID)
  enable_testing()
  add_executable(sln3_tests tests/sln3_tests.cpp)
  if(SLN3_BUILD_DESKTOP)
    target_compile_definitions(sln3_tests PRIVATE SLN3_WITH_PC_TESTS=1)
    target_link_libraries(sln3_tests PRIVATE sln3_pc_lib)
  else()
    target_link_libraries(sln3_tests PRIVATE sln3_proto)
  endif()
  add_test(NAME sln3_protocol_tests COMMAND sln3_tests)

  add_executable(sln3_sim_1000 tests/sim_1000_users.cpp)
  target_link_libraries(sln3_sim_1000 PRIVATE sln3_proto)
  if(NOT MSVC)
    target_compile_options(sln3_sim_1000 PRIVATE $<$<NOT:$<CONFIG:Debug>>:-O3>)
  endif()
endif()

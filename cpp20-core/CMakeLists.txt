cmake_minimum_required(VERSION 3.20)
project(nagrani_cpp20_core VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(NAGRANI_BUILD_TESTS "Build C++20 core unit tests" ON)
option(NAGRANI_BUILD_RELAY "Build standalone POSIX C++20 relay server" ON)

add_library(nagrani_core STATIC
  src/contact_hasher.cpp
  src/relay_engine.cpp
  src/jni_bridge.cpp
)

target_include_directories(nagrani_core
  PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

if(MSVC)
  target_compile_options(nagrani_core PRIVATE /W4 /permissive-)
else()
  target_compile_options(nagrani_core PRIVATE -Wall -Wextra -Wpedantic)
endif()

find_package(Threads REQUIRED)
target_link_libraries(nagrani_core PUBLIC Threads::Threads)

if(NAGRANI_BUILD_RELAY AND UNIX AND NOT ANDROID)
  add_executable(nagrani_relay src/main_relay.cpp)
  target_link_libraries(nagrani_relay PRIVATE nagrani_core)
  if(MSVC)
    target_compile_options(nagrani_relay PRIVATE /W4)
  else()
    target_compile_options(nagrani_relay PRIVATE -Wall -Wextra -Wpedantic)
  endif()
endif()

if(NAGRANI_BUILD_TESTS)
  enable_testing()
  add_executable(nagrani_tests tests/core_tests.cpp)
  target_link_libraries(nagrani_tests PRIVATE nagrani_core)
  add_test(NAME nagrani_core_unit_tests COMMAND nagrani_tests)
endif()

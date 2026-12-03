#include <exception>
#include <iomanip>
#include <iostream>
#define POWITACQ_IMPLEMENTATION 1
#include "powitacq_rgb.h"

int main(int argc, char** argv) {
    if (argc != 2) return 2;
    try {
        powitacq_rgb::BRDF material(argv[1]);
        std::cout << std::setprecision(9);
        powitacq_rgb::Vector3f a, b;
        while (std::cin >> a.x() >> a.y() >> a.z() >> b.x() >> b.y() >> b.z()) {
            const auto v = material.eval(a, b);
            const auto swapped = material.eval(b, a);
            std::cout << "sample " << v.x() << ' ' << v.y() << ' ' << v.z() << ' '
                      << swapped.x() << ' ' << swapped.y() << ' ' << swapped.z() << '\n';
        }
        return std::cin.eof() ? 0 : 3;
    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}

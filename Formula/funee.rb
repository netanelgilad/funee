class Funee < Formula
  desc "Rust-based TypeScript runtime with macros, HTTP imports, and tree-shaking"
  homepage "https://github.com/netanelgilad/funee"
  url "https://github.com/netanelgilad/funee/archive/refs/tags/v0.1.2.tar.gz"
  sha256 "b22fbe531ae25135ee4e111ce96de1ef0a668c97a4e5ee0fe6427d4dc86f806f"
  license "MIT"

  depends_on "rust" => :build

  def install
    system "cargo", "build", "--release"

    libexec.install "funee-lib"
    libexec.install "target/release/funee"
    (bin/"funee").write_env_script libexec/"funee", FUNEE_LIB_PATH: libexec/"funee-lib/index.ts"
  end

  test do
    (testpath/"hello.ts").write <<~TS
      import { log } from "host://console";
      export default () => {
        log("hello from brew test");
      };
    TS

    assert_match "hello from brew test", shell_output("#{bin}/funee #{testpath}/hello.ts")
  end
end

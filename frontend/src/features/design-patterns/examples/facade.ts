// Four parts, each with its own rules. They must run in the right order.
export class VirusScanner { scan(file: string) { if (file.includes('virus')) throw new Error('Virus found'); return `scanned ${file}`; } }
export class Converter { toMp4(file: string) { return file.replace(/\.\w+$/, '.mp4'); } }
export class Thumbnails { create(video: string) { return video.replace('.mp4', '.jpg'); } }
export class Library { add(video: string, picture: string) { return `${video} is online, picture ${picture}`; } }

// One door in front of them.
export class VideoUpload {
  constructor(
    private log: (line: string) => void,
    private scanner = new VirusScanner(),
    private converter = new Converter(),
    private thumbnails = new Thumbnails(),
    private library = new Library(),
  ) {}

  publish(file: string): string {
    this.log(this.scanner.scan(file));            // always first!
    const video = this.converter.toMp4(file);
    this.log(`converted to ${video}`);
    const picture = this.thumbnails.create(video);
    this.log(`made ${picture}`);
    return this.library.add(video, picture);
  }
}
